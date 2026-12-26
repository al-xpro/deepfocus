// The words of the pages that are mostly words (about, contact, privacy): plain data, drawn
// for people by components/Words.tsx and written as Markdown for agents by app/markdown.ts,
// so the two never disagree.

/** A run of text, or a link. */
export type Inline = string | { text: string; href: string };
/** A paragraph, or a list of them. */
export type Block = Inline[] | { list: Inline[][] };
export interface Section {
  title: string;
  blocks: Block[];
}
export interface WordsPage {
  title: string;
  description: string;
  lead: string;
  sections: Section[];
}
