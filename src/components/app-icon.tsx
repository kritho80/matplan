/** Enkelt app-ikon: grønn bakgrunn med tallerken. Brukes av ImageResponse. */
export function AppIcon({ size }: { size: number }) {
  const plate = size * 0.56;
  return (
    <div
      style={{
        width: size,
        height: size,
        background: "linear-gradient(180deg, #3cbf62 0%, #17823b 100%)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <div
        style={{
          width: plate,
          height: plate,
          borderRadius: plate,
          background: "white",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <div
          style={{
            width: plate * 0.62,
            height: plate * 0.62,
            borderRadius: plate,
            border: `${Math.max(2, size * 0.02)}px solid #b0dfbc`,
            display: "flex",
          }}
        />
      </div>
    </div>
  );
}
