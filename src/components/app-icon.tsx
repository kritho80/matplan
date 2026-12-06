/** Enkelt app-ikon: grønn bakgrunn med tallerken. Brukes av ImageResponse. */
export function AppIcon({ size }: { size: number }) {
  const plate = size * 0.56;
  return (
    <div
      style={{
        width: size,
        height: size,
        background: "#16a34a",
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
            border: `${Math.max(2, size * 0.02)}px solid #bbf7d0`,
            display: "flex",
          }}
        />
      </div>
    </div>
  );
}
