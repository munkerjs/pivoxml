import { SaxesParser } from "saxes";
import { sniffXmlCharset, sanitizeXmlText } from "./xml";

type Frame = { obj: Record<string, unknown>; text: string; rich: boolean };

const newFrame = (attrs: Record<string, string>): Frame => {
  const obj: Record<string, unknown> = {};
  let rich = false;
  for (const [k, v] of Object.entries(attrs)) { obj[`@_${k}`] = v; rich = true; }
  return { obj, text: "", rich };
};

const attach = (parent: Frame, key: string, val: unknown) => {
  if (key in parent.obj) {
    const ex = parent.obj[key];
    if (Array.isArray(ex)) ex.push(val); else parent.obj[key] = [ex, val];
  } else parent.obj[key] = val;
  parent.rich = true;
};

/**
 * XML akışını tek tek ürün düğümüne çözer (sabit bellek). Çıktı nesnesi fast-xml-parser
 * (ignoreAttributes:false, attributeNamePrefix:"@_", trimValues:true) ile paritedir.
 * @param productTag Ürün düğümünün etiket adı (productNodePath'in yaprağı, ör. "Product").
 */
export async function streamProducts(
  body: ReadableStream<Uint8Array>,
  productTag: string,
  onProduct: (obj: Record<string, unknown>) => void | Promise<void>,
  onBytes?: (deltaBytes: number) => void,
  shouldStop?: () => boolean,
  fxAttrs?: { usd?: string | null; eur?: string | null; gbp?: string | null },
  onFx?: (rates: Record<string, number>) => void,
): Promise<void> {
  const parser = new SaxesParser();
  let capturing = false;
  let stack: Frame[] = [];
  const pending: Record<string, unknown>[] = [];
  let parseErr: Error | null = null;

  const num = (v: string | undefined) => { if (v == null) return undefined; const n = parseFloat(String(v).replace(",", ".")); return isNaN(n) ? undefined : n; };

  parser.on("error", (e) => { parseErr = e as Error; });
  parser.on("opentag", (tag) => {
    const attrs = tag.attributes as Record<string, string>;
    // Herhangi bir düğümün (genelde kök/sarmalayıcı) attribute'ından döviz kurunu yakala.
    if (fxAttrs && onFx) {
      const r: Record<string, number> = {};
      const u = fxAttrs.usd ? num(attrs[fxAttrs.usd]) : undefined;
      const e = fxAttrs.eur ? num(attrs[fxAttrs.eur]) : undefined;
      const g = fxAttrs.gbp ? num(attrs[fxAttrs.gbp]) : undefined;
      if (u != null) r.USD = u; if (e != null) r.EUR = e; if (g != null) r.GBP = g;
      if (Object.keys(r).length) onFx(r);
    }
    if (!capturing) { if (tag.name === productTag) { capturing = true; stack = [newFrame(attrs)]; } return; }
    stack.push(newFrame(attrs));
  });
  parser.on("text", (t) => { if (capturing && stack.length) stack[stack.length - 1].text += t; });
  // CDATA (ör. <Baslik><![CDATA[...]]></Baslik>) ayrı event ile gelir; metne dahil et yoksa değer kaybolur.
  parser.on("cdata", (t) => { if (capturing && stack.length) stack[stack.length - 1].text += t; });
  parser.on("closetag", (tag) => {
    if (!capturing) return;
    const frame = stack.pop()!;
    const text = frame.text.trim();
    if (stack.length === 0) { capturing = false; pending.push(frame.obj); return; }
    let value: unknown;
    if (frame.rich) { if (text !== "") frame.obj["#text"] = text; value = frame.obj; } else value = text;
    attach(stack[stack.length - 1], tag.name, value);
  });

  const reader = body.getReader();
  // Kodlamayı ilk chunk'tan sez (UTF-16 feed'ler encoding="utf-8" yazıp UTF-16 kaydedebiliyor).
  // Decoder stateful; ilk chunk'tan sonra aynısını kullanırız (BOM ignoreBOM=false ile ayıklanır).
  let decoder: TextDecoder | null = null;
  let stopped = false;
  for (;;) {
    if (shouldStop?.()) { stopped = true; await reader.cancel().catch(() => {}); break; }
    const { done, value } = await reader.read();
    if (done) break;
    onBytes?.(value.byteLength);
    if (!decoder) decoder = new TextDecoder(sniffXmlCharset(value));
    // XML'de yasak kontrol karakterlerini at (bazı feed'ler açıklamaya ham 0x00-0x1F gömer → "disallowed character").
    parser.write(sanitizeXmlText(decoder.decode(value, { stream: true })));
    if (parseErr) throw parseErr;
    for (const p of pending) await onProduct(p);
    pending.length = 0;
  }
  // Erken durdurulduysa (aranan ürün bulundu / iptal): belge yarım kaldı; parser.close()
  // "unclosed tag" fırlatır. İstenerek durdurduğumuz için kapatmayı atlarız.
  if (!stopped) {
    parser.close();
    if (parseErr) throw parseErr;
  }
  for (const p of pending) await onProduct(p);
}
