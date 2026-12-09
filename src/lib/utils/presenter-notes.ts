import { marked, Renderer } from 'marked';
import DOMPurify from 'dompurify';

export function renderPresenterNotes(markdown: string) {
	const headings: { id: string; text: string; level: number }[] = [];
	const renderer = new Renderer();
	renderer.heading = function ({ tokens, depth }) {
		const id = `presenter-heading-${headings.length}`;
		const content = this.parser.parseInline(tokens);
		const text =
			DOMPurify.sanitize(content, { ALLOWED_TAGS: [], ALLOWED_ATTR: [], RETURN_DOM: true })
				?.textContent ?? '';
		headings.push({ id, text, level: depth });
		return `<h${depth} id="${id}">${content}</h${depth}>`;
	};
	// Notes stay local and cannot navigate the operator away from a live service.
	renderer.html = () => '';
	renderer.link = function ({ tokens }) {
		return this.parser.parseInline(tokens);
	};
	const html = marked.parse(markdown, { renderer, async: false, gfm: true });
	return {
		headings,
		html: DOMPurify.sanitize(html, {
			ALLOWED_TAGS: [
				'h1',
				'h2',
				'h3',
				'h4',
				'h5',
				'h6',
				'p',
				'br',
				'strong',
				'em',
				'del',
				's',
				'blockquote',
				'ul',
				'ol',
				'li',
				'pre',
				'code',
				'hr',
				'table',
				'thead',
				'tbody',
				'tr',
				'th',
				'td',
				'mark',
				'sup',
				'sub'
			],
			ALLOWED_ATTR: ['id', 'start'],
			ALLOW_DATA_ATTR: false,
			ALLOW_ARIA_ATTR: false
		})
	};
}
