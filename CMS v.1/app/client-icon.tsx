import { useEffect, useRef, useState } from "react";
import { Link2, Upload, X } from "lucide-react";
import type { Client } from "@/lib/types";

type IconProps = Pick<Client, "name" | "logo" | "iconColor">;
const colors = [
  "#ff5100",
  "#212124",
  "#6c54cd",
  "#3071d0",
  "#118578",
  "#ecc863",
];
function contrast(hex: string) {
  const linear = [1, 3, 5].map((i) => {
    const x = parseInt(hex.slice(i, i + 2), 16) / 255;
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722 > 0.179
    ? "#000"
    : "#fff";
}
export function ClientIcon({ name, logo, iconColor }: IconProps) {
  const [failed, fail] = useState("");
  const parts = name.trim().split(/\s+/);
  const initials = (
    (parts[0]?.[0] || "") + (parts[1]?.[0] || parts[0]?.[1] || "")
  ).toLocaleUpperCase("pl-PL");
  const image = logo && logo !== failed;
  return (
    <span
      aria-hidden="true"
      className={
        "initials hue" +
        ((name.charCodeAt(0) + name.length) % 5) +
        (image ? " has-logo" : "")
      }
      style={
        image
          ? { borderColor: iconColor || undefined }
          : iconColor
            ? { backgroundColor: iconColor, color: contrast(iconColor) }
            : undefined
      }
    >
      {image ? (
        <picture>
          <img
            key={logo}
            src={logo}
            width={48}
            height={48}
            alt=""
            decoding="async"
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => fail(logo)}
          />
        </picture>
      ) : (
        initials || "?"
      )}
    </span>
  );
}

async function thumbnail(file: File) {
  if (!/^image\/(png|jpeg|webp|gif|svg\+xml)$/i.test(file.type))
    throw new Error("Wybierz PNG, JPG, WebP, GIF lub SVG.");
  if (file.size > 8 * 1024 * 1024) throw new Error("Wybierz plik do 8 MB.");
  const src = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = src;
    await img.decode();
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx || !img.naturalWidth || !img.naturalHeight) throw new Error();
    for (const limit of [192, 144, 112]) {
      const ratio = Math.min(
        limit / Math.max(img.naturalWidth, img.naturalHeight),
        1,
      );
      canvas.width = Math.max(1, Math.round(img.naturalWidth * ratio));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * ratio));
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      for (const type of ["image/png", "image/webp"]) {
        const data = canvas.toDataURL(type, 0.93);
        if (data.startsWith("data:image/") && data.length <= 80000) return data;
      }
    }
    throw new Error();
  } catch {
    throw new Error(
      "Nie udało się odczytać obrazu. Spróbuj użyć pliku PNG lub JPG.",
    );
  } finally {
    URL.revokeObjectURL(src);
  }
}

export function IconEditor({
  client,
  name,
  block,
}: {
  client?: Client;
  name: string;
  block: (pending: boolean) => void;
}) {
  const initial = client?.logo || "";
  const [logo, select] = useState(initial);
  const [color, tint] = useState(client?.iconColor || "");
  const [link, setLink] = useState<string | null>(
    /^https:/i.test(initial) ? initial : null,
  );
  const [pending, wait] = useState(false);
  const [error, warn] = useState("");
  const upload = useRef<HTMLInputElement>(null);
  const version = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      version.current++;
    },
    [],
  );
  function reset() {
    clearTimeout(timer.current);
    version.current++;
    wait(false);
    warn("");
    block(false);
    setLink(null);
  }
  function checkLink(value: string) {
    reset();
    setLink(value);
    const id = version.current;
    const src = value.trim();
    if (!src) {
      select("");
      return;
    }
    block(true);
    try {
      const url = new URL(src);
      if (
        !/^https:\/\//i.test(src) ||
        url.protocol !== "https:" ||
        url.username ||
        url.password
      )
        throw new Error();
    } catch {
      warn("Wklej bezpośredni adres obrazu zaczynający się od https://");
      return;
    }
    wait(true);
    timer.current = setTimeout(() => {
      const img = new Image();
      img.referrerPolicy = "no-referrer";
      const stop = () => {
        if (id !== version.current) return;
        clearTimeout(timer.current);
        version.current++;
        wait(false);
        warn("Nie udało się wczytać logo. Sprawdź link lub wgraj plik.");
      };
      timer.current = setTimeout(stop, 12000);
      img.onerror = stop;
      img.onload = () => {
        if (id !== version.current) return;
        clearTimeout(timer.current);
        wait(false);
        block(false);
        select(src);
      };
      img.src = src;
    }, 350);
  }
  async function choose(file: File) {
    reset();
    const id = version.current;
    block(true);
    wait(true);
    try {
      const data = await thumbnail(file);
      if (id === version.current) select(data);
    } catch (e) {
      if (id === version.current) warn((e as Error).message);
    } finally {
      if (id === version.current) {
        wait(false);
        block(false);
      }
    }
  }
  return (
    <fieldset className="icon-editor">
      <legend>Logo i kolor</legend>
      {logo !== initial && <input type="hidden" name="logo" value={logo} />}
      {color !== (client?.iconColor || "") && (
        <input type="hidden" name="iconColor" value={color} />
      )}
      <div className="icon-layout">
        <ClientIcon name={name || "?"} iconColor={color} logo={logo} />
        <div className="icon-options">
          <div className="image-actions">
            <input
              hidden
              ref={upload}
              type="file"
              aria-label="Plik logo"
              accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) void choose(f);
              }}
            />
            <button type="button" onClick={() => upload.current?.click()}>
              <Upload />
              Wybierz plik
            </button>
            <button
              type="button"
              aria-expanded={link !== null}
              onClick={() => {
                const open = link === null;
                reset();
                if (open) setLink(/^https:/i.test(logo) ? logo : "");
              }}
            >
              <Link2 />Z linku
            </button>
            {logo && (
              <button
                type="button"
                className="bare"
                onClick={() => {
                  reset();
                  select("");
                }}
              >
                <X />
                Usuń logo
              </button>
            )}
          </div>
          <div className="swatches">
            <span>{logo ? "Obwódka" : "Kolor ikony"}</span>
            {colors.map((c) => (
              <button
                type="button"
                key={c}
                aria-pressed={c === color}
                aria-label={"Kolor " + c}
                style={{ background: c }}
                onClick={() => tint(c)}
              />
            ))}
            <input
              type="color"
              aria-label="Własny kolor"
              title="Własny kolor"
              value={color || colors[0]}
              onChange={(e) => tint(e.target.value)}
            />
            <button
              className="bare"
              type="button"
              aria-pressed={!color}
              onClick={() => tint("")}
            >
              Auto
            </button>
          </div>
        </div>
      </div>
      {link !== null && (
        <label>
          Link do logo
          <input
            type="url"
            maxLength={2048}
            value={link}
            placeholder="https://firma.pl/logo.png"
            onChange={(e) => checkLink(e.target.value)}
          />
          <small>
            Wklej bezpośredni link HTTPS. Przeglądarka pobierze obraz z tego
            adresu.
          </small>
        </label>
      )}
      {pending && <small role="status">Wczytywanie logo…</small>}
      {error && <p role="alert">{error}</p>}
    </fieldset>
  );
}
