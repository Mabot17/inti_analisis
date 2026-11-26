"use client";

/**
 * What: komponen Logo Kit dasar INTISATU memakai aset resmi /assets/inti-logo-node-network.svg
 * Why: menyatukan identitas visual INTI di login, sidebar, header mobile, dan layar loading global
 */
export function LogoInti({
  ukuran = "md",
  tampilkanLabel = false,
  subjudul = "Command Center Multi-Kanal",
  berdenyut = false,
}) {
  const petaUkuran = {
    sm: "w-8 h-8",
    md: "w-10 h-10",
    lg: "w-16 h-16",
    xl: "w-20 h-20",
  };

  return (
    <div className="inline-flex items-center gap-3">
      <div
        className={`relative flex items-center justify-center rounded-full border border-garis bg-white p-1.5 ${
          petaUkuran[ukuran] || petaUkuran.md
        }`}
      >
        {berdenyut ? (
          <span
            aria-hidden="true"
            className="absolute inset-0 rounded-full border border-[#D4AF37]/60 animate-ping"
          />
        ) : null}
        <img
          src="/assets/inti-logo-node-network.svg"
          alt="Logo INTISATU"
          className="w-full h-full object-contain relative z-10"
        />
      </div>
      {tampilkanLabel ? (
        <div className="leading-tight text-left">
          <div className="text-sm font-semibold tracking-wide text-ink">INTISATU</div>
          {subjudul ? <div className="text-[11px] text-ink-soft">{subjudul}</div> : null}
        </div>
      ) : null}
    </div>
  );
}
