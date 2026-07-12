<svelte:head><title>Home card</title></svelte:head>

<main>
	<p>svelte-build-og</p>
	<h1>Home</h1>
</main>

<style>
	:global(*) {
		box-sizing: border-box;
	}

	:global(body) {
		margin: 0;
		background: #0c0c0d;
		color: #f7f7f8;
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
		color: #a1a1aa;
		font-size: 24px;
	}

	h1 {
		margin: 0;
		font-size: 72px;
	}
</style>
