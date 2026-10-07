"use server";
import { auth } from "@/auth";
import { currentTenantId } from "@/lib/tenant";
import { requireModule } from "@/lib/moduleGate";
import { getTenantSubscriptionState } from "@/lib/subscription";
import {
  listAssistantChats,
  readAssistantChat,
  deleteAssistantChat,
  beginAssistantTurn,
  recordAssistantUsage,
  finishAssistantTurn,
  reserveAssistantCall,
  getActiveAiConfigForTenant,
  listAiModels,
} from "@velocity/db";
import { parseAssistantFiles, FILE_ERROR } from "@/lib/assistant/attachments";
import {
  classifyAssistantFailure,
  assistantFailureMessages,
} from "@/lib/assistant/errors";
import { answerAssistant } from "@/lib/assistant/engine";
import type {
  AssistantConversation,
  AssistantMessage,
  AssistantThread,
  AssistantSendResult,
} from "@/lib/assistant/types";
async function authorize() {
  const session = await auth(),
    tenantId = await currentTenantId();
  const user = session?.user as
    | {
        id?: string;
        isPlatformAdmin?: boolean;
        memberships?: { tenantId: string; role: string }[];
      }
    | undefined;
  if (
    !tenantId ||
    !user?.id ||
    !user.memberships?.some(
      m => m.tenantId === tenantId && m.role !== "supplier"
    )
  )
    throw new Error("Bu sohbete erişiminiz yok.");
  if (await requireModule("msc"))
    throw new Error("Ürün modülüne erişiminiz yok.");
  if (!user.isPlatformAdmin) {
    const sub = await getTenantSubscriptionState();
    if (sub?.state === "locked" || sub?.state === "suspended")
      throw new Error("Hesabınızın panel erişimi kapalı.");
  }
  return { tenantId, userId: user.id };
}
function view(
  raw: NonNullable<Awaited<ReturnType<typeof readAssistantChat>>>
): AssistantThread {
  const messages: AssistantMessage[] = [];
  for (const turn of raw.turns) {
    messages.push({
      id: turn.id + "-user",
      role: "user",
      content: turn.question,
      attachments: (turn.context?.attachments ?? []).map(
        ({ name, size, mimeType }) => ({ name, size, mimeType })
      ),
      createdAt: turn.createdAt.toISOString(),
      sources: [],
      inputTokens: 0,
      outputTokens: 0,
      costUsd: 0,
      observedAt: null,
    });
    messages.push({
      id: turn.id + "-assistant",
      role: "assistant",
      modelId: turn.context?.modelId,
      modelLabel: turn.context?.modelLabel,
      responseStyle: turn.context?.responseStyle,
      content:
        turn.answer ??
        (turn.leaseUntil.getTime() > Date.now()
          ? "Yanıt hazırlanıyor. Biraz sonra sohbeti yeniden açın."
          : "Yanıt tamamlanamadı. Mesajı tekrar gönderebilirsiniz."),
      createdAt: turn.updatedAt.toISOString(),
      sources: turn.sources,
      inputTokens: turn.inputTokens,
      outputTokens: turn.outputTokens,
      costUsd: turn.costKnown ? Number(turn.costUsd) : null,
      observedAt: turn.observedAt?.toISOString() ?? null,
    });
  }
  return {
    conversation: {
      id: raw.conversation.id,
      title: raw.conversation.title,
      updatedAt: raw.conversation.updatedAt.toISOString(),
    },
    messages,
  };
}
export async function listAssistantConversations(): Promise<
  AssistantConversation[]
> {
  const { tenantId, userId } = await authorize();
  return (await listAssistantChats(tenantId, userId)).map(c => ({
    ...c,
    updatedAt: c.updatedAt.toISOString(),
  }));
}
export async function getAssistantConversation(
  id: string
): Promise<AssistantThread | null> {
  const { tenantId, userId } = await authorize();
  const raw = await readAssistantChat(tenantId, userId, id);
  return raw ? view(raw) : null;
}
export async function deleteAssistantConversation(id: string): Promise<void> {
  const { tenantId, userId } = await authorize();
  await deleteAssistantChat(tenantId, userId, id);
}
async function sendMessage(
  input: {
    conversationId?: string;
    requestId: string;
    message: string;
    modelId?: string;
    responseStyle?: "short" | "standard" | "detailed";
  },
  fileData?: FormData
): Promise<AssistantThread> {
  const { tenantId, userId } = await authorize();
  if (
    !input ||
    typeof input.message !== "string" ||
    typeof input.requestId !== "string" ||
    (input.modelId !== undefined &&
      (typeof input.modelId !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
          input.modelId
        ))) ||
    (input.responseStyle !== undefined &&
      !["short", "standard", "detailed"].includes(input.responseStyle)) ||
    (input.conversationId !== undefined &&
      typeof input.conversationId !== "string")
  )
    throw new Error("Geçersiz mesaj.");
  const cfg = await getActiveAiConfigForTenant(tenantId, input.modelId);
  if (!cfg)
    throw new Error(
      "Önce Yapay Zekâ ayarlarından model ve API anahtarını tanımlayın."
    );
  cfg.userId = userId;
  const files = fileData?.getAll("files") ?? [];
  if (files.some(f => !(f instanceof File))) throw new Error(FILE_ERROR);
  const attachments = await parseAssistantFiles(files as File[]);
  const models = await listAiModels();
  const selected = models.find(
    m => m.provider === cfg.provider && m.modelId === cfg.modelId
  );
  const context = {
    modelId: selected?.id ?? input.modelId ?? cfg.modelId,
    modelLabel: selected?.label ?? cfg.modelId,
    provider: cfg.provider,
    responseStyle: input.responseStyle ?? ("standard" as const),
    attachments,
  };
  const turn = await beginAssistantTurn(tenantId, userId, {
    conversationId: input.conversationId,
    requestId: input.requestId,
    message: input.message,
    context,
  });
  if (!turn.cached) {
    let unaccountedCall = false;
    try {
      const raw = await readAssistantChat(
        tenantId,
        userId,
        turn.conversationId
      );
      const model = models.find(
        m => m.provider === cfg.provider && m.modelId === cfg.modelId
      );
      const rates = model
        ? {
            input: Number(model.inputCostPer1m),
            output: Number(model.outputCostPer1m),
          }
        : null;
      const history =
        raw?.turns
          .filter(t => t.id !== turn.turnId && t.status === "completed")
          .flatMap(t => [
            { role: "user" as const, content: t.question },
            { role: "assistant" as const, content: t.answer ?? "" },
          ]) ?? [];
      const result = await answerAssistant({
        cfg,
        attachments: [
          // Önceki turların METİN ekleri takip soruları için korunur (sohbet başına 40k karakterle sınırlı).
          // GÖRSELLER (base64, sohbet başına 6 MB'a kadar) yalnız ilk paylaşıldığı turda gönderilir;
          // her yeni turun 3 çağrısında tekrar göndermek maliyeti katlıyordu. Yorumu önceki yanıtta durur.
          ...(raw?.turns
            .filter(t => t.id !== turn.turnId)
            .flatMap(t => t.context?.attachments ?? [])
            .map(a =>
              a.base64
                ? {
                    ...a,
                    base64: undefined,
                    text:
                      a.text ||
                      "(Önceki mesajda paylaşılan görsel; içeriği önceki yanıtta yorumlandı. Yeniden incelenmesi gerekiyorsa kullanıcıdan tekrar eklemesini iste.)",
                  }
                : a
            ) ?? []),
          ...attachments,
        ],
        question: input.message.trim(),
        history,
        responseStyle: input.responseStyle,
        rates:
          rates && Object.values(rates).every(n => Number.isFinite(n) && n >= 0)
            ? rates
            : null,
        beforeCall: async () => {
          await reserveAssistantCall(
            tenantId,
            userId,
            turn.turnId,
            turn.leaseId
          );
          unaccountedCall = true;
        },
        onUsage: async u => {
          await recordAssistantUsage(
            tenantId,
            userId,
            turn.turnId,
            turn.leaseId,
            u
          );
          unaccountedCall = false;
        },
      });
      await finishAssistantTurn(
        tenantId,
        userId,
        turn.turnId,
        turn.leaseId,
        result
      );
    } catch (error) {
      // Sağlayıcı hata gövdeleri/sorgu metinleri istemciye veya sohbet geçmişine taşınmaz.
      if (unaccountedCall)
        await recordAssistantUsage(
          tenantId,
          userId,
          turn.turnId,
          turn.leaseId,
          {
            inputTokens: 0,
            outputTokens: 0,
            costUsd: null,
          }
        ).catch(() => {});
      const { code, message } = classifyAssistantFailure(error);
      console.error("[assistant:failure]", {
        turnId: turn.turnId,
        model: cfg.modelId,
        code,
        unaccountedCall,
      });
      await finishAssistantTurn(tenantId, userId, turn.turnId, turn.leaseId, {
        answer: message,
        sources: [],
        observedAt: null,
        error: true,
      }).catch(() => {});
      throw new Error(message);
    }
  }
  const raw = await readAssistantChat(tenantId, userId, turn.conversationId);
  if (!raw) throw new Error("Sohbet bulunamadı.");
  return view(raw);
}

/** Beklenen hata metinleri production Server Action redaksiyonuna takılmadan güvenli aktarılır. */
export async function sendAssistantMessage(
  input: {
    conversationId?: string;
    requestId: string;
    message: string;
    modelId?: string;
    responseStyle?: "short" | "standard" | "detailed";
  },
  fileData?: FormData
): Promise<AssistantSendResult> {
  try {
    return { ok: true, thread: await sendMessage(input, fileData) };
  } catch (error) {
    const safe = new Set([
      ...assistantFailureMessages,
      FILE_ERROR,
      "Sohbetin dosya sınırı doldu. Dosyalar için yeni sohbet başlatın.",
      "Bu sohbete erişiminiz yok.",
      "Ürün modülüne erişiminiz yok.",
      "Hesabınızın panel erişimi kapalı.",
      "Geçersiz mesaj.",
      "Geçersiz sohbet kimliği.",
      "Mesaj 1–4000 karakter olmalı.",
      "Önce Yapay Zekâ ayarlarından model ve API anahtarını tanımlayın.",
      "Bu istek kimliği başka bir mesaj için kullanılmış.",
      "Önceki yanıt hazırlanıyor. Biraz sonra tekrar deneyin.",
      "Saatlik 20 mesaj deneme sınırına ulaştınız. Biraz sonra tekrar deneyin.",
      "Bu mesaj için deneme sınırına ulaşıldı. Yeni mesaj gönderin.",
      "Bu sohbet 30 mesaja ulaştı. Yeni sohbet başlatın.",
      "Sohbet bulunamadı.",
      "Yanıt tamamlanamadı. AI ayarlarınızı ve kullanım kotanızı kontrol edip tekrar deneyin.",
    ]);
    return {
      ok: false,
      error:
        error instanceof Error && safe.has(error.message)
          ? error.message
          : "Sohbet isteği tamamlanamadı. Biraz sonra tekrar deneyin.",
    };
  }
}
