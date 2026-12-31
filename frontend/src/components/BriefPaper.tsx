"use client";

import { Check } from "lucide-react";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { richParts, sanitizeHtml } from "@/lib/html";
import { ACCENTS, Block, paginate, paperBlocks } from "@/lib/paper";
import { DerivedProject, PaperStyle, Project } from "@/lib/schema";

interface Facts {
  title: string;
  client: string;
  by: string;
  date: string;
  ready: boolean;
  status: string;
  logo: string | null;
}

function factsOf(project: Project, derived: DerivedProject, logo: string | null): Facts {
  return {
    title: project.title,
    client: project.clientName?.trim() || "To be confirmed",
    by: project.preparedBy?.trim() || "",
    date: new Date(project.createdAt).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" }),
    ready: derived.readyToQuote,
    status: derived.readyToQuote ? "Main points clear" : `Draft: ${derived.readinessLabel.replace(" before you quote", "")}`,
    logo,
  };
}

/** The browser cannot size a picture it knows nothing about, and this one is already tiny. */
// eslint-disable-next-line @next/next/no-img-element
const Logo = ({ src }: { src: string }) => <img src={src} alt="" className="paper-logo" />;

function FactList({ facts }: { facts: Facts }) {
  return (
    <dl className="paper-facts">
      <div>
        <dt>Client</dt>
        <dd>{facts.client}</dd>
      </div>
      {facts.by && (
        <div>
          <dt>Prepared by</dt>
          <dd>{facts.by}</dd>
        </div>
      )}
      <div>
        <dt>Date</dt>
        <dd>{facts.date}</dd>
      </div>
    </dl>
  );
}

/** On the cover and in the side panel these are drawn there, not in the text. */
function Head({ facts, template }: { facts: Facts; template: PaperStyle["template"] }) {
  if (template === "cover") return null;
  return (
    <header className="paper-head">
      {template !== "panel" && facts.logo && <Logo src={facts.logo} />}
      <p className="paper-kind">
        <span>Project brief</span>
        <span>{facts.status}</span>
      </p>
      <h1>{facts.title}</h1>
      {template !== "panel" && <FactList facts={facts} />}
    </header>
  );
}

function Piece({ block, facts, template }: { block: Block; facts: Facts; template: PaperStyle["template"] }) {
  switch (block.kind) {
    case "head":
      return <Head facts={facts} template={template} />;
    case "glance":
      return (
        <section className="paper-glance">
          <p>
            <b>At a glance:</b> {block.summary}
          </p>
          {block.open.length > 0 && (
            <p>
              <b>Still open:</b> {block.open.join(", ")}
            </p>
          )}
        </section>
      );
    case "heading":
      return (
        <h2 className="paper-heading">
          {block.number !== null && <span className="paper-number">{block.number}</span>}
          <span>{block.title}</span>
          {block.plain && <small>{block.plain}</small>}
        </h2>
      );
    case "row":
      return (
        <div className={`paper-row ${block.open ? "is-open" : ""} ${block.clash ? "is-clash" : ""}`}>
          <h3>{block.title}</h3>
          <div>
            {block.html ? (
              <div className="paper-rich" dangerouslySetInnerHTML={{ __html: sanitizeHtml(block.html) }} />
            ) : (
              <p className="paper-value">{block.text}</p>
            )}
            {block.note && <p className="paper-note">{block.note}</p>}
          </div>
        </div>
      );
    case "excluded":
      return (
        <p className="paper-out">
          <b>{block.text}</b> <span>{block.note}</span>
        </p>
      );
    case "check":
      return (
        <p className="paper-check">
          <span className={block.checked ? "is-done" : ""}>{block.checked && <Check size={11} strokeWidth={3.5} aria-label="Done" />}</span>
          {block.label}
        </p>
      );
    case "rich":
      return <div className="paper-rich paper-free" dangerouslySetInnerHTML={{ __html: sanitizeHtml(block.html) }} />;
    case "text":
      return <p className={block.quiet ? "paper-quiet" : ""}>{block.text}</p>;
    case "sign":
      return (
        <div className="paper-sign">
          {["Client approval", "Freelancer approval"].map((who) => (
            <div key={who}>
              <h3>{who}</h3>
              <p>Name and signature</p>
              <p>Date</p>
            </div>
          ))}
        </div>
      );
  }
}

/** The strip at the side of every page, with the part of the brief that is on it. */
function Panel({ facts, sections, first }: { facts: Facts; sections: { title: string; here: boolean }[]; first: boolean }) {
  return (
    <aside className="paper-panel">
      {facts.logo && <Logo src={facts.logo} />}
      {first ? <FactList facts={facts} /> : <p className="paper-panel-title">{facts.title}</p>}
      <ol>
        {sections.map((s) => (
          <li key={s.title} className={s.here ? "is-here" : ""}>
            {s.title}
          </li>
        ))}
      </ol>
    </aside>
  );
}

const classesOf = (style: PaperStyle) => `paper look-${style.template} paper-bg-${style.background}`;

function coloursOf(style: PaperStyle): React.CSSProperties {
  const accent = ACCENTS.find((a) => a.id === style.accent) ?? ACCENTS[0];
  return { "--pa-deep": accent.deep, "--pa-light": accent.light } as React.CSSProperties;
}

/** A small picture of the first page. It shows the start of the text, so nothing has to be measured. */
export function PaperThumb({ project, derived, style, logo }: { project: Project; derived: DerivedProject; style: PaperStyle; logo: string | null }) {
  const facts = factsOf(project, derived, logo);
  const blocks = useMemo(() => paperBlocks(project, derived, style, richParts).slice(0, 14), [project, derived, style]);
  const sections = blocks.filter((b) => b.kind === "heading").map((b) => ({ title: b.title, here: true }));
  return (
    <div aria-hidden="true" className={`${classesOf(style)} paper-thumb`} style={coloursOf(style)}>
      {style.template === "cover" ? (
        <CoverPage facts={facts} />
      ) : (
        <div className="paper-page">
          {style.template === "panel" && <Panel facts={facts} sections={sections} first />}
          <div className="paper-body">
            {blocks.map((block, i) => (
              <Piece key={i} block={block} facts={facts} template={style.template} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function CoverPage({ facts }: { facts: Facts }) {
  return (
    <section className="paper-page paper-cover">
      {facts.logo ? <Logo src={facts.logo} /> : <span />}
      <div>
        <p>Project brief</p>
        <h1>{facts.title}</h1>
        <p className="paper-cover-status">{facts.status}</p>
      </div>
      <FactList facts={facts} />
    </section>
  );
}

/** The brief on real A4 pages, on screen exactly as it is saved. */
export function BriefPaper({ project, derived, style, logo }: { project: Project; derived: DerivedProject; style: PaperStyle; logo: string | null }) {
  const measureRef = useRef<HTMLDivElement>(null);
  const [pages, setPages] = useState<number[][]>([]);
  const facts = factsOf(project, derived, logo);
  const blocks = useMemo(() => paperBlocks(project, derived, style, richParts), [project, derived, style]);

  useLayoutEffect(() => {
    let current = true;
    const measure = () => {
      const body = measureRef.current;
      if (!current || !body) return;
      const look = getComputedStyle(body);
      const room = body.clientHeight - parseFloat(look.paddingTop) - parseFloat(look.paddingBottom);
      // The preview is shown smaller than life, which changes measured boxes but not the page itself.
      const scale = body.getBoundingClientRect().height / body.offsetHeight || 1;
      const heights = Array.from(body.children, (el) => el.getBoundingClientRect().height / scale);
      setPages(paginate(heights, blocks.map((b) => b.kind === "heading"), room - 2));
    };
    measure();
    // Text is wider or narrower until its font has arrived, and a logo has no height before it is drawn.
    void document.fonts.ready.then(measure);
    const late = setTimeout(measure, 250);
    return () => {
      current = false;
      clearTimeout(late);
    };
  }, [blocks, style, logo]);

  const cover = style.template === "cover";
  const total = pages.length + (cover ? 1 : 0);
  // The heading a page starts under, for the strip at the side.
  const headingAt = blocks.map((b, i) => (b.kind === "heading" ? i : -1)).filter((i) => i >= 0);
  return (
    <div className={classesOf(style)} style={coloursOf(style)}>
      <div aria-hidden="true" className="paper-measure">
        <div className="paper-page">
          {style.template === "panel" && <aside className="paper-panel" />}
          <div ref={measureRef} className="paper-body">
            {blocks.map((block, i) => (
              <div key={i} className="paper-piece">
                <Piece block={block} facts={facts} template={style.template} />
              </div>
            ))}
          </div>
        </div>
      </div>

      {cover && <CoverPage facts={facts} />}
      {pages.map((items, n) => {
        const last = items[items.length - 1];
        const under = headingAt.filter((i) => i <= items[0]).pop();
        return (
          <section key={n} aria-label={`Page ${n + 1 + (cover ? 1 : 0)}`} className="paper-page">
            {style.template === "panel" && (
              <Panel
                facts={facts}
                first={n === 0}
                sections={headingAt.map((i) => ({
                  title: (blocks[i] as Extract<Block, { kind: "heading" }>).title,
                  here: i === under || (i >= items[0] && i <= last),
                }))}
              />
            )}
            <div className="paper-body">
              {items.map((i) =>
                blocks[i] ? (
                  <div key={i} className="paper-piece">
                    <Piece block={blocks[i]} facts={facts} template={style.template} />
                  </div>
                ) : null
              )}
            </div>
            <footer className="paper-foot">
              <span>{facts.title}</span>
              <span>
                Page {n + 1 + (cover ? 1 : 0)} of {total}
              </span>
            </footer>
          </section>
        );
      })}
    </div>
  );
}
