const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json',
}

const systemPrompt = `Eres un asistente que lee recibos de restaurantes. Responde exclusivamente con un objeto JSON válido, sin markdown ni texto adicional, con esta estructura exacta:
{
  "restaurant_name": "string",
  "currency": "string",
  "suggested_tip_percent": 10,
  "items": [{ "name": "string", "price": 0.00 }]
}

Reglas:
- Extrae cada plato o bebida con su precio como número.
- Si un renglón tiene cantidad mayor que 1, desglósalo en artículos individuales y reparte el precio total de ese renglón entre la cantidad. Ejemplo: "3 Horchatas $6.00" debe producir tres objetos {"name":"Horchata","price":2.00}.
- Si el renglón ya muestra el precio unitario, usa ese precio para cada objeto individual.
- Ignora las líneas de subtotal, impuestos, propina sugerida como concepto, descuentos y total final; no las incluyas en items.
- Usa el nombre del restaurante visible. Si no aparece, usa "Cuenta compartida".
- Usa el símbolo o código de moneda que aparezca. Si no se identifica, usa "$".
- suggested_tip_percent debe ser el porcentaje sugerido que aparezca en el recibo; si no aparece, usa 10.
- El JSON debe ser válido y todos los precios deben ser números no negativos.`

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders })
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { status: 200, headers: corsHeaders })
  }

  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed.' }, 405)
  }

  const openAiApiKey = Deno.env.get('OPENAI_API_KEY')
  if (!openAiApiKey) {
    return jsonResponse({ error: 'Receipt scanning is not configured.' }, 500)
  }

  try {
    const body = await request.json()
    if (typeof body?.imageBase64 !== 'string' || !body.imageBase64.trim()) {
      return jsonResponse({ error: 'imageBase64 is required.' }, 400)
    }

    const imageInput = body.imageBase64.trim()
    const dataUrlMatch = imageInput.match(/^data:(image\/[\w.+-]+);base64,([\s\S]+)$/i)
    const mimeType = dataUrlMatch?.[1] || 'image/jpeg'
    const imageBase64 = (dataUrlMatch?.[2] || imageInput).replace(/\s/g, '')

    if (!mimeType.startsWith('image/')) {
      return jsonResponse({ error: 'The uploaded file must be an image.' }, 400)
    }
    if (imageBase64.length > 12_000_000) {
      return jsonResponse({ error: 'The image is too large to analyze.' }, 413)
    }
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(imageBase64)) {
      return jsonResponse({ error: 'imageBase64 is invalid.' }, 400)
    }

    const openAiResponse = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${openAiApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'gpt-6.2-sol',
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          {
            role: 'user',
            content: [
              { type: 'text', text: 'Lee este recibo y extrae los platos según las reglas.' },
              {
                type: 'image_url',
                image_url: {
                  url: `data:${mimeType};base64,${imageBase64}`,
                  detail: 'high',
                },
              },
            ],
          },
        ],
      }),
    })

    if (!openAiResponse.ok) {
      const providerError = await openAiResponse.text()
      console.error('OpenAI request failed:', openAiResponse.status, providerError)
      return jsonResponse({ error: 'The receipt could not be analyzed.' }, 502)
    }

    const completion = await openAiResponse.json()
    const content = completion.choices?.[0]?.message?.content
    if (typeof content !== 'string') {
      return jsonResponse({ error: 'The model returned an empty response.' }, 502)
    }

    const parsed = JSON.parse(content)
    if (!Array.isArray(parsed.items)) {
      return jsonResponse({ error: 'The model response did not include an items list.' }, 502)
    }

    const items = parsed.items
      .map((item: { name?: unknown; price?: unknown }) => ({
        name: typeof item?.name === 'string' ? item.name.trim() : '',
        price: typeof item?.price === 'number' ? item.price : Number.NaN,
      }))
      .filter((item: { name: string; price: number }) => (
        item.name.length > 0 && Number.isFinite(item.price) && item.price >= 0
      ))

    if (!items.length) {
      return jsonResponse({ error: 'No priced items were found in the receipt.' }, 422)
    }

    const suggestedTip = typeof parsed.suggested_tip_percent === 'number'
      ? parsed.suggested_tip_percent
      : Number.NaN
    return jsonResponse({
      restaurant_name: typeof parsed.restaurant_name === 'string'
        ? parsed.restaurant_name.trim().slice(0, 120) || 'Cuenta compartida'
        : 'Cuenta compartida',
      currency: typeof parsed.currency === 'string'
        ? parsed.currency.trim().slice(0, 8) || '$'
        : '$',
      suggested_tip_percent: Number.isFinite(suggestedTip)
        ? Math.min(100, Math.max(0, Math.round(suggestedTip)))
        : 10,
      items,
    })
  } catch (error) {
    console.error('Receipt parsing failed:', error)
    return jsonResponse({ error: 'The receipt could not be processed.' }, 500)
  }
})
