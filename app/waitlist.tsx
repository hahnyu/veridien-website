import { useRef, useState, type FormEvent, type MouseEvent } from "react";
import { Select } from "./select";
import { ENDPOINT, INTERESTS, LIMITS, ROLES } from "./waitlist-fields";

const DIALOG_ID = "waitlist";

type Entry = {
  name: string;
  email: string;
  organization: string;
  role: string;
  interest: string;
};

type Status = "idle" | "sending" | "done" | "error";

/** Opens the form over the page. Every "Join the waitlist" button calls this. */
export function openWaitlist() {
  const dialog = document.getElementById(DIALOG_ID);
  if (dialog instanceof HTMLDialogElement && !dialog.open) dialog.showModal();
}

/**
 * Tells a listener each time the form opens or closes, so that what moves behind it can stop meanwhile.
 * Returns the function that ends the watch.
 */
export function watchWaitlist(listener: (open: boolean) => void) {
  const dialog = document.getElementById(DIALOG_ID);
  if (!(dialog instanceof HTMLDialogElement)) return () => {};
  // showModal() and close() both change the open attribute, in every browser.
  const observer = new MutationObserver(() => listener(dialog.open));
  observer.observe(dialog, { attributes: true, attributeFilter: ["open"] });
  return () => observer.disconnect();
}

/** The same answers as an email, so a failed request never loses what the person typed. */
function mailto(contact: string, entry: Entry) {
  const body = [
    `Name: ${entry.name}`,
    `Email: ${entry.email}`,
    `Hospital or program: ${entry.organization}`,
    `Role: ${entry.role}`,
    `Interested in: ${entry.interest}`,
  ].join("\n");
  return `mailto:${contact}?subject=${encodeURIComponent("Veridien waitlist")}&body=${encodeURIComponent(body)}`;
}

/** The waitlist form, in a dialog that stays closed until a button opens it. Render it once per page. */
export function WaitlistDialog({ contact }: { contact: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const pressedOutside = useRef(false);
  const [status, setStatus] = useState<Status>("idle");
  const [entry, setEntry] = useState<Entry | null>(null);

  const close = () => dialog.current?.close();

  // The backdrop belongs to the dialog element, so a press and release that both land on the element
  // itself, not on the panel inside it, are outside. A drag that only ends outside is a text selection.
  function press(event: MouseEvent<HTMLDialogElement>) {
    pressedOutside.current = event.target === event.currentTarget;
  }

  function release(event: MouseEvent<HTMLDialogElement>) {
    if (pressedOutside.current && event.target === event.currentTarget) close();
    pressedOutside.current = false;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const text = (key: string) => String(fields.get(key) ?? "").trim();
    const next: Entry = {
      name: text("name"),
      email: text("email"),
      organization: text("organization"),
      role: text("role"),
      interest: text("interest"),
    };
    setEntry(next);
    // People never see this field, so anything in it was typed by a script.
    if (text("website")) {
      setStatus("done");
      return;
    }
    setStatus("sending");
    try {
      const response = await fetch(ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(next),
      });
      // Only the backend's own yes counts. A 200 that is some other page must not read as stored.
      const answer: unknown = response.ok ? await response.json() : null;
      const stored = typeof answer === "object" && answer !== null && "ok" in answer && answer.ok === true;
      if (!stored) throw new Error(`Waitlist request failed: ${response.status}`);
      setStatus("done");
    } catch {
      setStatus("error");
    }
  }

  return (
    <dialog
      ref={dialog}
      id={DIALOG_ID}
      className="waitlist-dialog"
      aria-labelledby="waitlist-title"
      onMouseDown={press}
      onClick={release}
    >
      <div className="waitlist">
        {/* Once the sign-up is stored, the thanks is all the panel says: it takes the title's place. */}
        {status === "done" && entry ? (
          <div className="waitlist-done" role="status">
            <h2 id="waitlist-title">Thanks for your interest.</h2>
            <p>We’ll write to {entry.email} when there’s news.</p>
            <button className="waitlist-submit" type="button" onClick={close}>
              Done
            </button>
          </div>
        ) : (
          <>
            <div className="waitlist-head">
              <h2 id="waitlist-title">Join the waitlist</h2>
              <p>Be the first to hear when the trainer is ready for your program.</p>
            </div>
            <form className="waitlist-fields" action={ENDPOINT} method="post" onSubmit={submit}>
              <label className="field">
                <span>Name</span>
                <input name="name" type="text" autoComplete="name" required maxLength={LIMITS.name} />
              </label>
              <label className="field">
                <span>Email</span>
                <input
                  name="email"
                  type="email"
                  autoComplete="email"
                  inputMode="email"
                  spellCheck={false}
                  required
                  maxLength={LIMITS.email}
                />
              </label>
              <label className="field">
                <span>Hospital or program</span>
                <input
                  name="organization"
                  type="text"
                  autoComplete="organization"
                  maxLength={LIMITS.organization}
                />
              </label>
              <Select name="role" label="Role" options={ROLES} />
              <Select name="interest" label="Interested in" options={INTERESTS} />
              <label className="waitlist-trap" aria-hidden="true">
                Website
                <input name="website" type="text" tabIndex={-1} autoComplete="off" />
              </label>
              <div className="waitlist-send">
                <button className="waitlist-submit" type="submit" disabled={status === "sending"}>
                  {status === "sending" ? "Joining…" : "Join the waitlist"}
                </button>
                <p className="waitlist-note" role={status === "error" ? "alert" : undefined}>
                  {status === "error" && entry ? (
                    <>
                      That didn’t go through.{" "}
                      <a className="partner-mail" href={mailto(contact, entry)}>
                        Send it by email
                      </a>
                    </>
                  ) : (
                    "We’ll only use this to contact you about Veridien."
                  )}
                </p>
              </div>
            </form>
          </>
        )}
        {/* Last in the panel, so the dialog opens with the first field focused, not this. */}
        <button className="waitlist-close" type="button" aria-label="Close" onClick={close}>
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M3 3l10 10M13 3 3 13" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </button>
      </div>
    </dialog>
  );
}
