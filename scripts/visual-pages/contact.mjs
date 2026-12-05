// Spec: contact → Puck document.
// Reads the live `pages` entry from the local D1 and maps its two top-level blocks
// to a HeroBand (h1 "Contact" + intro lede), a ContactFormSection ("Send a Note"
// + the locked form), a PlateSection ("Email Us" + the contact address) and a
// CtaSection ("Book an Appointment" + the Schedule button).
//
// The native page renders a two-column split (form on the left, the Email/Schedule
// rail on the right). The Puck kit has no two-column layout component, so the page
// is stacked: form, then the email plate, then the appointment CTA. This is a
// deliberate visual change, documented in docs/visual-editor.html.
// The contact_form marker is a fixed, code-locked block (the site's only form) —
// it is not editable. The native `pages` entry remains the fallback authority.
import { fetchLocalEntry } from "../lib-visual-page.mjs";
import { renderBlocks } from "../../src/lib/rich.ts";
import {
	assert, ptText, childrenOf, findHeading, ptBodyHtml, validatePuckDoc,
} from "../lib-puck-build.mjs";

export const slug = "contact";
export const description = "Contact Held in Humanity — email us or book a free 30-minute consultation.";

export default async function build() {
	const entry = await fetchLocalEntry("pages", slug);
	assert(entry?.status === "published", `${slug} is not published (status=${entry?.status})`);
	const blocks = Array.isArray(entry?.data?.content) ? entry.data.content : [];
	assert(blocks.length === 2, `expected 2 top-level blocks, got ${blocks.length}`);

	// ---- block 0: cream band (h1 + intro) ----
	const hero = blocks[0];
	assert(hero?._type === "band", `block 0: expected a band, got ${hero?._type}`);
	const heroChildren = childrenOf(hero, "hero band");
	const heroH1 = findHeading(heroChildren, "h1", "hero");
	const introBlocks = heroChildren.filter((b) => b !== heroH1 && b?._type === "block");
	assert(introBlocks.length === 1, `hero: expected 1 intro block, got ${introBlocks.length}`);
	const heroLede = renderBlocks(introBlocks);

	// ---- block 1: cream cols (form + rail) ----
	const cols = blocks[1];
	assert(cols?._type === "cols", `block 1: expected a cols block, got ${cols?._type}`);
	const columns = Array.isArray(cols?.columns) ? cols.columns : [];
	assert(columns.length === 2, `expected 2 columns, got ${columns.length}`);

	// left column: h2 "Send a Note" + contact_form marker
	const leftCol = columns[0];
	const leftBlocks = Array.isArray(leftCol) ? leftCol : leftCol?.blocks;
	assert(Array.isArray(leftBlocks) && leftBlocks.length >= 2, "left column: expected at least 2 blocks");
	const noteH2 = leftBlocks.find((b) => b?._type === "block" && b.style === "h2");
	assert(noteH2, "left column: expected an h2");
	assert(ptText(noteH2, "Send a Note") === "Send a Note", `Send a Note: unexpected heading "${ptText(noteH2, "Send a Note")}"`);
	const formMarker = leftBlocks.find((b) => b?._type === "contact_form");
	assert(formMarker, "left column: expected a contact_form marker");

	// right column: h2 "Email Us" + email + h2 "Book an Appointment" + cta
	const rightCol = columns[1];
	const rightBlocks = Array.isArray(rightCol) ? rightCol : rightCol?.blocks;
	assert(Array.isArray(rightBlocks) && rightBlocks.length >= 4, "right column: expected at least 4 blocks");
	const emailH2 = rightBlocks.find((b) => b?._type === "block" && b.style === "h2");
	assert(emailH2, "right column: expected an h2");
	assert(ptText(emailH2, "Email Us") === "Email Us", `Email Us: unexpected heading "${ptText(emailH2, "Email Us")}"`);
	const emailIndex = rightBlocks.indexOf(emailH2);
	const emailTextBlock = rightBlocks[emailIndex + 1];
	assert(emailTextBlock?._type === "block", "right column: expected an email text block after the h2");
	const emailText = ptText(emailTextBlock, "email address");
	assert(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(emailText), `unexpected email "${emailText}"`);

	const apptH2 = [...rightBlocks].reverse().find((b) => b?._type === "block" && b.style === "h2");
	assert(apptH2, "right column: expected an h2 for Book an Appointment");
	assert(ptText(apptH2, "Book an Appointment") === "Book an Appointment", `Book an Appointment: unexpected heading "${ptText(apptH2, "Book an Appointment")}"`);

	const ctaBlock = rightBlocks.find((b) => b?._type === "cta" || b?._type === "cta_block");
	assert(ctaBlock, "right column: expected a cta block");
	const ctaItem = (ctaBlock.items ?? [])[0];
	assert(ctaItem, "right column: expected a cta item");
	const scheduleLabel = String(ctaItem.label ?? "").trim();
	const scheduleHref = String(ctaItem.href ?? "").trim();
	assert(scheduleLabel, "cta: expected a non-empty label");
	assert(scheduleHref, "cta: expected a non-empty href");

	const content = [
		{
			id: "contact-hero",
			type: "HeroBand",
			props: {
				heading: ptText(heroH1, "hero heading"),
				lede: heroLede,
				ctaLabel: "",
				ctaHref: "",
				secondaryLabel: "",
				secondaryHref: "",
				align: "left",
				textScale: "default",
				spacing: "default",
				width: "default",
			},
		},
		{
			id: "contact-send-a-note",
			type: "ContactFormSection",
			props: {
				heading: ptText(noteH2, "Send a Note"),
				surface: "default",
				textScale: "default",
				spacing: "default",
				width: "default",
			},
		},
		{
			id: "contact-email",
			type: "PlateSection",
			props: {
				heading: ptText(emailH2, "Email Us"),
				anchorId: "",
				body: await ptBodyHtml([emailTextBlock], "email"),
				surface: "default",
				align: "left",
				textScale: "default",
				spacing: "default",
				width: "default",
				linkLabel: "",
				linkHref: "",
			},
		},
		{
			id: "contact-appointment",
			type: "CtaSection",
			props: {
				heading: ptText(apptH2, "Book an Appointment"),
				body: "",
				linkLabel: scheduleLabel,
				linkHref: scheduleHref,
				surface: "default",
				textScale: "default",
				spacing: "default",
				width: "default",
			},
		},
	];

	validatePuckDoc({ slug, content });
	return { title: entry.data?.title ?? "Contact", description, puckData: { root: {}, content } };
}
