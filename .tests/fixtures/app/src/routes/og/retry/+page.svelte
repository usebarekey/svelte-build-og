<svelte:head><title>Retry card</title></svelte:head>

<main>
	<p>svelte-build-og</p>
	<h1>Ready after a cold start</h1>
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
		max-width: 520px;
		margin: 0;
		font-size: 56px;
	}
</style>
