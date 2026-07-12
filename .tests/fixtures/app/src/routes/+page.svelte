<script lang="ts">
	import { resolved } from "svelte-build-og";

	const home_image = resolved("home");
	const docs_image = resolved("docs", { category: "ser", slug: "intro" });
</script>

<svelte:head>
	<meta property="og:image" content={docs_image} />
</svelte:head>

<img src={home_image} alt="Home OG card" />
