import fs from "fs";
import { XMLParser } from "fast-xml-parser";
const buf = fs.readFileSync(process.env.SP + "/aksel.xml");

function run(label, decode) {
  try {
    const xml = decode();
    const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@_", trimValues: true, maxNestedTags: 100000 });
    const root = parser.parse(xml);
    const keys = Object.keys(root);
    console.log(label, "-> parse OK. kök anahtarlar:", keys.slice(0,3), "; ilk 60 char:", JSON.stringify(xml.slice(0,60)));
  } catch (e) {
    console.log(label, "-> PATLADI:", e.constructor.name + ":", String(e.message).slice(0,120));
  }
}
run("utf-8  decode (bizim varsayılan)", () => new TextDecoder().decode(buf));
run("utf-16le decode (doğru)",          () => new TextDecoder("utf-16le").decode(buf));
