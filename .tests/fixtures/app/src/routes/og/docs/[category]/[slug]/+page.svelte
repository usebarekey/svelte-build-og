<script lang="ts">
	let { data, params } = $props();
</script>

<main>
	<p>{params.category}</p>
	<h1>{data.title}</h1>
</main>

<style>
	:global(*) {
		box-sizing: border-box;
	}

	:global(body) {
		margin: 0;
		background: #111827;
		color: #f9fafb;
		font-family: Arial, sans-serif;
	}

	main {
		display: grid;
		width: 600px;
		height: 315px;
		place-content: center;
		text-align: center;
	}

	p {
		color: #67e8f9;
		font-size: 24px;
	}

	h1 {
		margin: 0;
		font-size: 72px;
	}
</style>
