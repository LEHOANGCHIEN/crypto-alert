import sanitizeHtml from 'sanitize-html';
import { cutAtWord, htmlToText } from '../../common/plain-text';
import { normalizeTitle } from './news-item';

/** Less text than this is a teaser, a paywall or a failed extraction, not an article. */
export const ARTICLE_MIN_CHARS = 800;
/** Longer than any news article: not stored. */
export const ARTICLE_HTML_MAX = 200_000;
/** What the AI reads of an article (decision 7d §13.5). */
export const AI_TEXT_MAX = 6_000;

/** `titleVi`: also a known title, for the Vietnamese translation of an article (news-ai-fixes §4). */
export type ArticleContext = { url: string; title: string; sourceName: string; titleVi?: string | null };

const TAGS = ['p', 'h2', 'h3', 'h4', 'ul', 'ol', 'li', 'blockquote', 'strong', 'em', 'b', 'i', 'a', 'img', 'figure', 'figcaption', 'br', 'hr', 'pre', 'code'];
/** Elements that go together with their text; every other unknown element is only unwrapped. */
const DROPPED_WITH_TEXT = ['script', 'style', 'noscript', 'iframe', 'form', 'svg', 'math', 'template', 'object', 'embed', 'video', 'audio', 'canvas', 'button', 'select', 'option', 'textarea', 'head', 'title'];

/** Absolute address with one of the schemes, else null. */
function absolute(value: string | undefined, base: string, schemes: readonly string[]): string | null {
  if (!value?.trim()) return null;
  try {
    const u = new URL(value.trim(), base);
    return schemes.includes(u.protocol) && !u.username && !u.password ? u.href : null;
  } catch {
    return null;
  }
}

const isPixel = (attribs: sanitizeHtml.Attributes): boolean => [attribs.width, attribs.height].some((v) => v !== undefined && Number.parseInt(v, 10) <= 2);

/** Blocks that held only something we removed, from the inside out. */
function dropEmpty(html: string): string {
  let before: string;
  let after = html;
  do {
    before = after;
    after = before.replace(/<(p|h2|h3|h4|li|ul|ol|blockquote|strong|em|b|i|figure|figcaption|pre|code)>(?:\s|&nbsp;|<br \/>)*<\/\1>/g, '').replace(/<a [^>]*>\s*<\/a>/g, '');
  } while (after !== before);
  return after.trim();
}

const FIRST_BLOCK = /^<(p|h2|h3|h4)>((?:(?!<\/\1>)[\s\S])*)<\/\1>\s*/;
const LAST_PARAGRAPH = /<p>((?:(?!<p>)[\s\S])*)<\/p>$/;
const WORDPRESS_FOOTER = /^(?:This|The) post [\s\S]*(?:first appeared|appeared first) on /;

/** A sign-up or "read more" box that the extraction took for the end of the article. */
const TAIL_HEADING = /<(h[234])>((?:(?!<\/\1>)[\s\S])*)<\/\1>/g;
const TAIL_TITLE = /\bnewsletter\b|^(?:related|recommended|read (?:more|next)|more from)\b/i;
const TAIL_MAX_CHARS = 600;

function dropTail(html: string): string {
  for (const m of html.matchAll(TAIL_HEADING)) if (TAIL_TITLE.test(htmlToText(m[2])) && htmlToText(html.slice(m.index + m[0].length)).length <= TAIL_MAX_CHARS) return html.slice(0, m.index).trim();
  return html;
}

/** Decrypt puts an advert for its own trading account between the paragraphs. A "Did you know?" with another text is part of the article. */
const PROMO = /<(h[234])>Did you know\?<\/\1>\s*<p>((?:(?!<\/p>)[\s\S])*)<\/p>\s*/g;
const dropPromos = (html: string): string => html.replace(PROMO, (box, _tag, text: string) => (/Decrypt Money Account/i.test(htmlToText(text)) ? '' : box));

/** One leading piece of a block: white space, a line break, an image, a link or an emphasis with its text, or plain text. */
const LEADING_NODE = /^(?:\s+|<br \/>|<img [^>]*\/>|<a [^>]*>(?:(?!<\/a>)[\s\S])*<\/a>|<(strong|em|b|i)>(?:(?!<\/\1>)[\s\S])*<\/\1>|[^<]+)/;

/**
 * A publisher's header inside the first block (news-ai-fixes §4: "Bitcoin Magazine" link, line break, cover image, line break,
 * the title again as a link): its leading pieces whose text is the source name or the title go, with the line breaks around them;
 * images stay. Stops at the first other piece, so a title later in the text is kept.
 */
function dropLeadingHeader(html: string, known: Set<string>): string {
  const m = FIRST_BLOCK.exec(html);
  if (!m) return html;
  const images: string[] = [];
  let inner = m[2];
  let dropped = false;
  for (let piece = LEADING_NODE.exec(inner); piece; piece = LEADING_NODE.exec(inner)) {
    const node = piece[0];
    if (node.startsWith('<img')) images.push(node);
    else if (node.trim() !== '' && node !== '<br />') {
      if (!known.has(normalizeTitle(htmlToText(node)))) break;
      dropped = true;
    }
    inner = inner.slice(node.length);
  }
  if (!dropped) return html;
  const rest = inner.trim();
  const body = [images.join(''), rest].filter((part) => part !== '').join('<br />\n');
  const gap = /\s*$/.exec(m[0])![0]; // the white space after the block, as it was
  return `<${m[1]}>${body}</${m[1]}>${gap}${html.slice(m[0].length)}`.trim();
}

/** The page shows the title and the source above the text: not again as its first lines. Nor the WordPress footer line. */
function dropRepeats(html: string, { title, sourceName, titleVi }: ArticleContext): string {
  const known = new Set([title, sourceName, `${sourceName} ${title}`, ...(titleVi ? [titleVi] : [])].map(normalizeTitle));
  let rest = dropLeadingHeader(html, known);
  for (let m = FIRST_BLOCK.exec(rest); m && !m[2].includes('<img') && known.has(normalizeTitle(htmlToText(m[2]))); m = FIRST_BLOCK.exec(rest)) rest = rest.slice(m[0].length);
  const last = LAST_PARAGRAPH.exec(rest);
  return last && WORDPRESS_FOOTER.test(htmlToText(last[1])) ? rest.slice(0, last.index).trim() : rest;
}

/** Hyphen, non-breaking hyphen, figure dash and minus sign are missing in our font and would come from another one. En and em dashes stay. */
const plainHyphens = (text: string): string => text.replace(/[\u2010\u2011\u2012\u2212]/g, '-');

/** One removal can uncover the next one; repeated until nothing changes, so cleaning a stored article again changes nothing. */
function tidy(html: string, context: ArticleContext): string {
  let before: string;
  let after = html;
  do {
    before = after;
    after = dropRepeats(dropTail(dropPromos(dropEmpty(before))), context);
  } while (after !== before);
  return after;
}

/**
 * HTML of a publisher → the only HTML this app ever shows from outside (decision 7d §13.2): a fixed list of tags, no style, no
 * event handler, absolute http(s) links that open in a new tab, https images without a referrer. Applied to its own result it changes nothing.
 */
export function sanitizeArticle(html: string, context: ArticleContext): string {
  const clean = sanitizeHtml(html, {
    allowedTags: TAGS,
    allowedAttributes: { a: ['href', 'target', 'rel'], img: ['src', 'alt', 'loading', 'referrerpolicy'] },
    allowedSchemes: ['http', 'https'],
    allowedSchemesByTag: { img: ['https'] },
    allowProtocolRelative: false,
    disallowedTagsMode: 'discard',
    nonTextTags: DROPPED_WITH_TEXT,
    transformTags: {
      h1: 'h2',
      h5: 'h4',
      h6: 'h4',
      a: (_tag, attribs): sanitizeHtml.Tag => {
        const href = absolute(attribs.href, context.url, ['http:', 'https:']);
        return href === null ? { tagName: 'span', attribs: {} } : { tagName: 'a', attribs: { href, target: '_blank', rel: 'noopener noreferrer nofollow' } };
      },
      img: (_tag, attribs): sanitizeHtml.Tag => {
        const src = isPixel(attribs) ? null : absolute(attribs.src, context.url, ['https:']);
        return { tagName: 'img', attribs: src === null ? {} : { src, alt: attribs.alt ?? '', loading: 'lazy', referrerpolicy: 'no-referrer' } };
      },
    },
    textFilter: plainHyphens, // text nodes only, never an address or an attribute
    exclusiveFilter: (frame) => frame.tag === 'img' && !frame.attribs.src,
  }).replaceAll('\u0000', '');
  return tidy(clean, context);
}

/** Plain text of a sanitized article, one line or paragraph per block. */
export const articleText = (html: string): string => htmlToText(html.replace(/<\/(?:h2|h3|h4|li|blockquote|figcaption|pre)>/g, '$&<br />').replace(/<hr \/>/g, '<br />'));

/** What the AI reads. */
export const aiText = (html: string): string => cutAtWord(articleText(html), AI_TEXT_MAX);

/** The sanitized article, or null when it is too short or too long to be one. */
export function articleHtml(html: string, context: ArticleContext): string | null {
  const clean = sanitizeArticle(html, context);
  return clean.length <= ARTICLE_HTML_MAX && articleText(clean).length >= ARTICLE_MIN_CHARS ? clean : null;
}
