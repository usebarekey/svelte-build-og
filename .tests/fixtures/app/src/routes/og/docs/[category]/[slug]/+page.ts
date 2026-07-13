import { error } from "@sveltejs/kit";

const documents = import.meta.glob<{ metadata: { title: string } }>("/src/content/**/*.mdx", {
	eager: true,
});

export const entries = () => [
	{ category: "ser", slug: "installation" },
	{ category: "ser", slug: "intro" },
];

export const load = ({ params }: { params: { category: string; slug: string } }) => {
	const document = documents[`/src/content/${params.category}/${params.slug}.mdx`];
	if (!document) error(404, "Document not found");
	return { title: document.metadata.title };
};
