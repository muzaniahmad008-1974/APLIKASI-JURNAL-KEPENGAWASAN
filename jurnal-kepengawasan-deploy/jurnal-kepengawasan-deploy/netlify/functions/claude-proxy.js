// Fungsi serverless Netlify: meneruskan permintaan "Saran AI" dari aplikasi
// ke Anthropic API tanpa pernah mengekspos API key ke peramban pengguna.
// Atur environment variable ANTHROPIC_API_KEY di dashboard Netlify
// (Site settings > Environment variables) sebelum deploy produksi.

exports.handler = async function (event) {
  if (event.httpMethod !== "POST") {
    return {
      statusCode: 405,
      body: JSON.stringify({ error: "Metode tidak diizinkan, gunakan POST." }),
    };
  }

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return {
      statusCode: 500,
      body: JSON.stringify({
        error: "ANTHROPIC_API_KEY belum diatur di environment variable Netlify.",
      }),
    };
  }

  let payload;
  try {
    payload = JSON.parse(event.body || "{}");
  } catch (e) {
    return { statusCode: 400, body: JSON.stringify({ error: "Body permintaan tidak valid (bukan JSON)." }) };
  }

  const messages = payload.messages;
  if (!messages) {
    return { statusCode: 400, body: JSON.stringify({ error: "Field 'messages' wajib diisi." }) };
  }
  const model = payload.model || process.env.ANTHROPIC_MODEL || "claude-sonnet-5";
  const max_tokens = payload.max_tokens || 1000;

  try {
    const upstream = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({ model, max_tokens, messages }),
    });
    const data = await upstream.json();
    return {
      statusCode: upstream.status,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    };
  } catch (err) {
    return {
      statusCode: 502,
      body: JSON.stringify({ error: "Gagal menghubungi Anthropic API. Coba lagi sebentar lagi." }),
    };
  }
};
