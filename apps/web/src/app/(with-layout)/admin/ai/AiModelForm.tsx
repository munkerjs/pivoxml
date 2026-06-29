import type { AiModelRow } from "@velocity/db";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { saveModel } from "./actions";

export function AiModelForm({ model }: { model?: AiModelRow }) {
  return (
    <form action={saveModel} className="grid items-end gap-3 sm:grid-cols-6">
      {model && <input type="hidden" name="id" value={model.id} />}
      <div className="space-y-1.5">
        <Label>Sağlayıcı</Label>
        <select name="provider" defaultValue={model?.provider ?? "anthropic"} className="h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none">
          <option value="anthropic">Anthropic</option>
          <option value="openai">OpenAI</option>
          <option value="gemini">Gemini</option>
        </select>
      </div>
      <div className="space-y-1.5 sm:col-span-2"><Label>Model ID</Label><Input name="modelId" defaultValue={model?.modelId} placeholder="claude-sonnet-4-6" required /></div>
      <div className="space-y-1.5"><Label>Giriş ($/1M)</Label><Input name="inputCostPer1m" type="number" step="0.0001" defaultValue={model?.inputCostPer1m ?? "0"} /></div>
      <div className="space-y-1.5"><Label>Çıkış ($/1M)</Label><Input name="outputCostPer1m" type="number" step="0.0001" defaultValue={model?.outputCostPer1m ?? "0"} /></div>
      <div className="space-y-1.5 sm:col-span-2"><Label>Etiket</Label><Input name="label" defaultValue={model?.label} placeholder="Görünen ad" /></div>
      <div className="flex items-center gap-2"><Switch name="isActive" defaultChecked={model?.isActive ?? true} /><Label>Aktif</Label></div>
      <div className="flex justify-end sm:col-span-6"><Button type="submit">{model ? "Güncelle" : "Model Ekle"}</Button></div>
    </form>
  );
}
