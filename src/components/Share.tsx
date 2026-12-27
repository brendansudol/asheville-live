import { useContext, useEffect, useRef, useState } from "react";
import { Check, Copy, CarFront, Grid2X2, Scan, Share2, X } from "lucide-react";
import type { LinkOption } from "@/lib/sharing";
import { Dialog } from "./Viewer";
import { PrivateWall } from "./FamilySession";

export function Share({ options, onClose }: { options: LinkOption[]; onClose: () => void }) {
  const [current, pick] = useState(options[0]);
  const [state, setState] = useState<"ready" | "copied" | "manual">("ready");
  const field = useRef<HTMLInputElement>(null);
  const privateWall = useContext(PrivateWall);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
  const url = new URL(current.href, location.origin).href;
  useEffect(() => {
    if (state !== "copied") return;
    const timer = setTimeout(() => setState("ready"), 2600);
    return () => clearTimeout(timer);
  }, [state]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setState("copied");
    } catch {
      field.current?.select();
      setState("manual");
    }
  };
  const send = async () => {
    try {
      await navigator.share({ title: "Asheville Live · " + current.title, url });
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) await copy();
    }
  };
  return (
    <Dialog label="Share view" onClose={onClose} className="share-dialog">
      <div className="viewer-head">
        <h2>Share view</h2>
        <button className="icon-btn" aria-label="Close" onClick={onClose}>
          <X />
        </button>
      </div>
      <div className="share-content">
        {options.map((choice) => {
          const Icon =
            choice.kind === "traffic" || choice.href === "/traffic"
              ? CarFront
              : choice.kind === "visible"
                ? Scan
                : Grid2X2;
          const selected = current === choice;
          return (
            <button
              key={choice.kind}
              className="share-choice"
              aria-pressed={selected}
              onClick={() => {
                pick(choice);
                setState("ready");
              }}
            >
              <Icon size={20} />
              <span>
                <strong>{choice.title}</strong>
                <small>{choice.note}</small>
              </span>
              {selected && <Check size={17} />}
            </button>
          );
        })}
        <p className="share-note">
          {local
            ? "This link only works on this computer. Share from the hosted site."
            : privateWall
              ? "Send the shared password separately."
              : "Private sites also require an invitation."}
        </p>
        <div className="share-address">
          <input
            ref={field}
            readOnly
            aria-label="View link"
            value={url}
            onFocus={(event) => event.target.select()}
            onClick={(event) => event.currentTarget.select()}
          />
          <button className="action primary" onClick={copy}>
            {state === "copied" ? <Check /> : <Copy />}
            {state === "copied" ? "Copied" : "Copy link"}
          </button>
          {!local && typeof navigator.share === "function" && (
            <button
              className="action"
              onClick={send}
              aria-label="Share via another app"
              title="Share via another app"
            >
              <Share2 />
            </button>
          )}
        </div>
        <span role="status" className={state === "manual" ? "share-note" : "sr-only"}>
          {state === "manual" ? "Copy the selected link." : state === "copied" ? "View link copied" : ""}
        </span>
      </div>
    </Dialog>
  );
}
