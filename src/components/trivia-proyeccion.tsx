"use client";

// Pantalla grande de la trivia (proyector / TV). Solo lee de la base: sigue
// el estado en vivo que maneja Staff desde la app (eventos/{id}/trivia/vivo)
// y muestra la pregunta, la cuenta regresiva, cuánta gente respondió, el
// resultado de cada opción, el ranking y los ganadores (podio + finalistas).
import { onValue, ref } from "firebase/database";
import { useEffect, useState } from "react";
import { database } from "@/lib/firebase";

type Fase = "espera" | "pregunta" | "revelada" | "ranking" | "ganador";
type Vivo = {
  ronda: string | null;
  fase: Fase;
  preguntaId?: string | null;
  texto?: string | null;
  opciones?: string[] | null;
  numero?: number;
  total?: number;
  inicio?: number;
  duracion?: number;
  puntos?: number;
  resta?: number;
  correcta?: number | null;
  conteo?: number[] | null;
  ganador?: { key: string; nombre: string; puntos: number } | null;
  ganadores?: { key: string; nombre: string; grupo?: string | null; puntos: number }[] | null;
};
type Puntaje = { key: string; nombre: string; grupo?: string | null; puntos: number; tiempo: number };
type Finalista = { key: string; nombre: string; grupo?: string | null; puntos: number; numero?: number };

// Cada voto del público suma esto a un finalista (igual que PUNTOS_VOTO en
// utils/trivia.ts de la app: si se cambia uno, cambiar el otro).
const PUNTOS_VOTO = 10;

// En la final no se muestran nombres: cada finalista es un número y un color
// (igual que COLORES_FINALISTA en utils/trivia.ts de la app). Los nombres se
// revelan en el podio.
const COLORES = [
  { nombre: "Rojo", hex: "#E53935", texto: "#FFFFFF" },
  { nombre: "Azul", hex: "#1E63E9", texto: "#FFFFFF" },
  { nombre: "Verde", hex: "#2BB24C", texto: "#FFFFFF" },
  { nombre: "Amarillo", hex: "#F5C400", texto: "#1A1A1A" },
  { nombre: "Violeta", hex: "#8E44EF", texto: "#FFFFFF" },
  { nombre: "Naranja", hex: "#FF7A00", texto: "#FFFFFF" },
  { nombre: "Rosa", hex: "#FF4FA3", texto: "#FFFFFF" },
  { nombre: "Celeste", hex: "#29C5F6", texto: "#1A1A1A" },
  { nombre: "Blanco", hex: "#F2F2F2", texto: "#1A1A1A" },
  { nombre: "Marrón", hex: "#8D5A3B", texto: "#FFFFFF" },
];
const colorDe = (numero: number) => COLORES[(Math.max(1, numero) - 1) % COLORES.length];

function Ficha({ numero, tam }: { numero: number; tam: string }) {
  const c = colorDe(numero);
  return (
    <span
      className="flex shrink-0 items-center justify-center rounded-full font-black"
      style={{ width: tam, height: tam, fontSize: `calc(${tam} * 0.5)`, backgroundColor: c.hex, color: c.texto }}
    >
      {numero}
    </span>
  );
}

const FORMAS = ["▲", "●", "■", "★"];

// Estilo gráfico Y-TEC / YPF: negro azulado con brillo turquesa y letras
// blancas. Mismos colores que utils/triviaTemas.ts de la app: si se cambia
// uno, cambiar el otro.
const t = {
  marca: "Y-TEC", fondo: "#03080C",
  brillo: "radial-gradient(ellipse 70% 60% at 85% 0%, rgba(0,178,198,0.5), transparent 70%), radial-gradient(ellipse 50% 50% at 100% 100%, rgba(31,91,216,0.4), transparent 70%)",
  texto: "#E6F4F6", titulo: "#FFFFFF", suave: "#9BC3CC", acento: "#00B2C6", destacado: "#5FE3F0", mal: "#FF2E63",
  primero: "#00B2C6", opciones: ["#00B2C6", "#1F5BD8", "#F2A900", "#7A3DFF"],
};

const nombreRonda = (r: string) => (r === "final" ? "Final" : "Ronda general");

function useValor<T>(path: string | null, inicial: T): T {
  const [valor, setValor] = useState<{ path: string | null; v: T }>({ path, v: inicial });
  useEffect(() => {
    if (!path) return;
    return onValue(ref(database, path), (s) => setValor({ path, v: (s.val() ?? inicial) as T }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);
  return valor.path === path ? valor.v : inicial;
}

export function TriviaProyeccion({ eventoId }: { eventoId: string }) {
  const base = `eventos/${eventoId}`;
  const vivo = useValor<Vivo | null>(`${base}/trivia/vivo`, null);
  const finalistas = useValor<Record<string, Finalista>>(`${base}/trivia/finalistas`, {});
  const offset = useValor<number>(".info/serverTimeOffset", 0);
  const respuestas = useValor<Record<string, unknown>>(
    vivo?.ronda && vivo.preguntaId ? `${base}/trivia/respuestas/${vivo.ronda}/${vivo.preguntaId}` : null,
    {},
  );
  // votos/{preguntaId}/{invitado} = { f: finalista }: el público vota un número
  // en cada pregunta de la final.
  const votosData = useValor<Record<string, Record<string, { f?: string }>>>(vivo?.ronda === "final" ? `${base}/trivia/votos` : null, {});
  const votos: Record<string, number> = {};
  Object.values(votosData).forEach((dePregunta) =>
    Object.values(dePregunta ?? {}).forEach((v) => { if (v?.f) votos[v.f] = (votos[v.f] ?? 0) + 1; }),
  );
  const puntajesData = useValor<Record<string, Omit<Puntaje, "key">>>(
    vivo?.ronda && vivo.fase === "ranking" ? `${base}/trivia/puntajes/${vivo.ronda}` : null,
    {},
  );

  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    if (vivo?.fase !== "pregunta") return;
    const id = setInterval(() => setAhora(Date.now()), 200);
    return () => clearInterval(id);
  }, [vivo?.fase]);

  const restante =
    vivo?.fase === "pregunta" && vivo.inicio && vivo.duracion
      ? Math.max(0, vivo.inicio + vivo.duracion - (ahora + offset))
      : 0;

  return (
    <div
      className="fixed inset-0 z-[1000] flex flex-col overflow-hidden"
      style={{ backgroundColor: t.fondo, backgroundImage: t.brillo, color: t.texto }}
    >
      <header className="flex items-center justify-between px-[4vw] py-[2.5vh] text-[2.2vh] font-semibold uppercase tracking-[0.3em]" style={{ color: t.suave }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/ytec-blanco.svg" alt={t.marca} className="h-[5vh] w-auto" />
        <span>{vivo?.ronda ? `Trivia · ${nombreRonda(vivo.ronda)}` : "Trivia"}</span>
      </header>
      <main className="flex flex-1 flex-col items-center justify-center px-[4vw] pb-[4vh]">
        <Contenido
          vivo={vivo}
          restante={restante}
          respondieron={Object.keys(respuestas).length}
          finalistas={Object.values(finalistas)
            .sort((a, b) => (a.numero ?? 999) - (b.numero ?? 999) || b.puntos - a.puntos)
            .map((f, i) => ({ ...f, numero: f.numero ?? i + 1 }))}
          votos={votos}
          puntajes={Object.entries(puntajesData)
            .map(([key, v]) => ({ key, ...v }))
            // En la final, los votos del público suman al puntaje.
            .map((p) => (vivo?.ronda === "final" ? { ...p, puntos: (p.puntos ?? 0) + (votos[p.key] ?? 0) * PUNTOS_VOTO } : p))
            .sort((a, b) => b.puntos - a.puntos || a.tiempo - b.tiempo)}
        />
      </main>
    </div>
  );
}

function Contenido({ vivo, restante, respondieron, finalistas, puntajes, votos = {} }: {
  vivo: Vivo | null; restante: number; respondieron: number; finalistas: Finalista[]; puntajes: Puntaje[]; votos?: Record<string, number>;
}) {
  if (!vivo?.ronda) {
    return (
      <div className="text-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/ytec-blanco.svg" alt={t.marca} className="mx-auto mb-[4vh] h-[18vh] w-auto" style={{ filter: `drop-shadow(0 0 4vh ${t.acento})` }} />
        <p className="text-[8vh] font-bold leading-none tracking-[0.3em]" style={{ color: t.acento }}>TRIVIA</p>
        <p className="mt-[3vh] text-[3.5vh]">Abrí la app, entrá a tu pase y tocá <b>TRIVIA</b> para ver tu grupo.</p>
      </div>
    );
  }

  if (vivo.fase === "ganador") {
    // Todos los finalistas en orden: podio (2º · 1º · 3º) y abajo el resto.
    // Si el estado es de una versión vieja de la app (solo `ganador`), se usa ese.
    const lista = vivo.ganadores ?? (vivo.ganador ? [vivo.ganador] : []);
    // Acá se revelan los nombres, junto al número y color con que se votó.
    const numeroDe = Object.fromEntries(finalistas.map((f) => [f.key, f.numero ?? 0]));
    const podio = [1, 0, 2].filter((i) => lista[i]);
    const resto = lista.slice(3);
    const ALTURA = ["16vh", "11vh", "7vh"];
    const MEDALLA = ["🥇", "🥈", "🥉"];
    return (
      <div className="flex w-full flex-col items-center text-center">
        <p className="text-[3.5vh] uppercase tracking-[0.3em]" style={{ color: t.suave }}>Ganadores de la trivia</p>
        <div className="mt-[3vh] flex items-end justify-center gap-[2vw]">
          {podio.map((i) => (
            <div key={lista[i].key} className="flex w-[28vw] flex-col items-center">
              <p className="flex items-center gap-[1vw] text-[6vh] leading-none">
                {MEDALLA[i]}
                {!!numeroDe[lista[i].key] && <Ficha numero={numeroDe[lista[i].key]} tam="5vh" />}
              </p>
              <p
                className={`mt-[1vh] font-bold leading-tight text-white ${i === 0 ? "animate-pulse text-[5.5vh]" : "text-[4vh]"}`}
                style={i === 0 ? { textShadow: `0 0 4vh ${t.acento}` } : undefined}
              >
                {lista[i].nombre}
              </p>
              <p className="mt-[0.5vh] text-[3vh] font-semibold" style={{ color: t.destacado }}>{lista[i].puntos} pts</p>
              <div
                className="mt-[1.5vh] flex w-full items-start justify-center rounded-t-[1.5vh] pt-[1vh] text-[5vh] font-black text-white"
                style={{ height: ALTURA[i], backgroundColor: i === 0 ? t.acento : "rgba(0,178,198,0.25)" }}
              >
                {i + 1}
              </div>
            </div>
          ))}
        </div>
        {resto.length > 0 && (
          <div className="mt-[3vh] grid w-full max-w-[80vw] grid-flow-col gap-x-[3vw] gap-y-[1vh] text-left text-[2.8vh]"
            style={{ gridTemplateRows: `repeat(${Math.min(resto.length, 4)}, auto)` }}>
            {resto.map((g, j) => (
              <div key={g.key} className="flex items-baseline gap-[1vw]">
                <span className="w-[3vw] text-right font-bold" style={{ color: t.suave }}>{j + 4}º</span>
                {!!numeroDe[g.key] && <Ficha numero={numeroDe[g.key]} tam="3.2vh" />}
                <span className="flex-1 truncate text-white">{g.nombre}</span>
                <span className="font-semibold" style={{ color: t.destacado }}>{g.puntos}</span>
              </div>
            ))}
          </div>
        )}
        {lista.length === 0 && <p className="mt-[4vh] text-[6vh] text-white">—</p>}
      </div>
    );
  }

  if (vivo.fase === "espera") {
    const esFinal = vivo.ronda === "final";
    return (
      <div className="w-full text-center">
        <p className="text-[4vh] uppercase tracking-[0.3em]" style={{ color: t.acento }}>{esFinal ? "Llegó la" : "¡Empieza la trivia!"}</p>
        <p className="text-[18vh] font-bold leading-none text-white">{esFinal ? "Final" : "Juegan todos"}</p>
        {esFinal ? (
          <>
            <div className="mx-auto mt-[4vh] flex max-w-[85vw] flex-wrap justify-center gap-[2.5vw]">
              {finalistas.map((f) => (
                <div key={f.key} className="flex flex-col items-center gap-[0.8vh]">
                  <Ficha numero={f.numero ?? 0} tam="11vh" />
                  <span className="text-[2.4vh] uppercase tracking-[0.15em]" style={{ color: t.suave }}>{colorDe(f.numero ?? 0).nombre}</span>
                  <span className="text-[2.6vh] font-semibold" style={{ color: t.destacado }}>♥ {votos[f.key] ?? 0}</span>
                </div>
              ))}
            </div>
            <p className="mt-[4vh] text-[3.2vh]">¿No clasificaste? <b>En cada pregunta, votá un número</b> desde la app: cada voto le suma {PUNTOS_VOTO} puntos a ese finalista.</p>
          </>
        ) : (
          <p className="mt-[3vh] text-[4vh]">Abran la app, entren a su pase y toquen <b>TRIVIA</b>. ¡La primera pregunta está por salir!</p>
        )}
      </div>
    );
  }

  if (vivo.fase === "ranking") {
    const numeroDe = Object.fromEntries(finalistas.map((f) => [f.key, f.numero ?? 0]));
    return (
      <div className="w-full max-w-[70vw]">
        <p className="mb-[3vh] text-center text-[6vh] font-bold text-white">Ranking · {nombreRonda(vivo.ronda)}</p>
        <ol className="space-y-[1vh]">
          {puntajes.slice(0, 10).map((p, i) => (
            <li
              key={p.key}
              className={`flex items-center gap-[2vw] rounded-[1.5vh] px-[2vw] py-[1.2vh] text-[3.4vh] ${i === 0 ? "text-white" : "bg-white/10"}`}
              style={i === 0 ? { backgroundColor: t.primero } : undefined}
            >
              <span className="w-[4vw] font-bold">{i + 1}</span>
              {vivo.ronda === "final" ? (
                <span className="flex flex-1 items-center gap-[1vw]">
                  <Ficha numero={numeroDe[p.key] ?? 0} tam="5vh" />
                  <span>Nº {numeroDe[p.key] ?? "?"} · {colorDe(numeroDe[p.key] ?? 0).nombre}</span>
                </span>
              ) : (
                <span className="flex-1 truncate">{p.nombre}</span>
              )}
              {vivo.ronda === "final" ? null : <span className="text-[2.6vh]" style={{ color: t.suave }}>{p.grupo}</span>}
              {vivo.ronda === "final" && !!votos[p.key] && <span className="text-[2.6vh]" style={{ color: i === 0 ? "#fff" : t.destacado }}>♥ {votos[p.key]}</span>}
              <span className="font-bold">{p.puntos}</span>
            </li>
          ))}
        </ol>
      </div>
    );
  }

  // Pregunta abierta o revelada.
  const opciones = vivo.opciones ?? [];
  const revelada = vivo.fase === "revelada";
  const total = (vivo.conteo ?? []).reduce((a, b) => a + b, 0);
  const segs = Math.ceil(restante / 1000);
  return (
    <div className="flex w-full flex-1 flex-col">
      <div className="flex items-center justify-between text-[3vh]">
        <span>Pregunta {vivo.numero}/{vivo.total}</span>
        {revelada ? (
          <span>{total} respuestas</span>
        ) : (
          <span>{respondieron} respondieron</span>
        )}
      </div>
      <div className="flex flex-1 items-center justify-center gap-[4vw] py-[3vh]">
        <div className="max-w-[75vw] text-center">
          <p className="text-[6.5vh] font-bold leading-tight text-white">{vivo.texto}</p>
          <p className="mt-[1.5vh] text-[3vh] font-semibold" style={{ color: t.destacado }}>
            Vale {vivo.puntos ?? 100} pts{vivo.resta ? ` · si errás o no respondés, restás ${vivo.resta}` : ""}
          </p>
        </div>
        {!revelada && (
          <div
            className="flex h-[16vh] w-[16vh] shrink-0 items-center justify-center rounded-full text-[8vh] font-bold text-white"
            style={{ backgroundColor: segs <= 5 ? t.mal : t.acento, boxShadow: `0 0 5vh ${segs <= 5 ? t.mal : t.acento}` }}
          >
            {segs}
          </div>
        )}
      </div>
      <div className="grid grid-cols-2 gap-[2vh]">
        {opciones.map((op, i) => {
          const esCorrecta = revelada && vivo.correcta === i;
          const n = vivo.conteo?.[i] ?? 0;
          return (
            <div
              key={i}
              className="relative flex items-center gap-[2vw] overflow-hidden rounded-[2vh] px-[2.5vw] py-[3.5vh] text-[4vh] font-bold text-white transition-opacity duration-500"
              style={{ backgroundColor: t.opciones[i], opacity: revelada && !esCorrecta ? 0.3 : 1 }}
            >
              {revelada && total > 0 && (
                <div className="absolute inset-y-0 left-0 bg-black/20" style={{ width: `${(n / total) * 100}%` }} />
              )}
              <span className="relative">{FORMAS[i]}</span>
              <span className="relative flex-1">{op}</span>
              {revelada && <span className="relative">{esCorrecta ? `✓ ${n}` : n}</span>}
            </div>
          );
        })}
      </div>
      {/* En la final, el público vota por número desde la app (sin nombres):
          acá se ve quién es cada número y cuántos votos lleva. */}
      {vivo.ronda === "final" && finalistas.length > 0 && (
        <div className="mt-[2.5vh]">
          <p className="mb-[1vh] text-center text-[2.3vh] uppercase tracking-[0.2em]" style={{ color: t.suave }}>
            Público: votá un número desde la app · +{PUNTOS_VOTO} por voto
          </p>
          <div className="flex flex-wrap justify-center gap-[1vw] text-[2.4vh]">
            {finalistas.map((f) => (
              <span key={f.key} className="flex items-center gap-[0.6vw] rounded-full bg-white/10 py-[0.5vh] pl-[0.5vh] pr-[1.2vw]">
                <Ficha numero={f.numero ?? 0} tam="4vh" />
                <span style={{ color: t.destacado }}>♥ {votos[f.key] ?? 0}</span>
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
