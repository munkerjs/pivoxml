"use client";
import * as React from "react";

/** Açılışta yazdırma diyaloğunu tetikler + ekranda (yazdırmada gizli) bir "Yazdır / PDF" düğmesi. */
export default function PrintControls() {
  React.useEffect(() => {
    const h = setTimeout(() => window.print(), 400);
    return () => clearTimeout(h);
  }, []);
  return (
    <div className="no-print" style={{ position: "fixed", top: 16, right: 16, display: "flex", gap: 8 }}>
      <button onClick={() => window.print()} style={{ background: "#4f46e5", color: "#fff", border: 0, borderRadius: 6, padding: "8px 14px", fontSize: 14, cursor: "pointer" }}>
        Yazdır / PDF olarak kaydet
      </button>
      <button onClick={() => window.close()} style={{ background: "#e2e8f0", color: "#0f172a", border: 0, borderRadius: 6, padding: "8px 14px", fontSize: 14, cursor: "pointer" }}>
        Kapat
      </button>
    </div>
  );
}
