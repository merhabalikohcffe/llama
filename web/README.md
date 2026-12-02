# LLaMA Sohbet

Türkçe sohbet arayüzü, [MLC-AI WebLLM](https://github.com/mlc-ai/web-llm) ile Llama 3.2 1B Instruct modelini doğrudan ziyaretçinin tarayıcısında çalıştırır. Kullanım için Gemini/Groq gibi bir AI API anahtarı ya da ayrı inference sunucusu gerekmez.

## Gereksinimler

- Güncel, WebGPU destekli masaüstü tarayıcı (Chrome veya Edge önerilir).
- HTTPS ya da yerel geliştirmede `localhost`; HTTP altındaki sıradan web adreslerinde WebGPU çalışmayabilir.
- WebGPU destekli GPU ve model için yaklaşık 879 MB tahmini VRAM. Gerçek bellek ihtiyacı tarayıcıya, bağlama ve cihaza göre değişir.
- WebLLM modülünü ve model dosyalarını ilk seferde almak için internet bağlantısı. İndirilen model varlıkları WebLLM tarafından tarayıcı önbelleğinde saklanır.

## Başlatma

Node.js 20+ gerekir. Sunucu statik arayüzü sunar; model çıkarımı kullanıcının cihazında gerçekleşir.

```bash
npm start
```

Ardından `http://localhost:3000` adresini açın ve bir mesaj gönderin. İlk mesajda `@mlc-ai/web-llm` 0.2.89 sürümü ile `Llama-3.2-1B-Instruct-q4f16_1-MLC` modeli indirilip hazırlanır. Kenar çubuğunda yükleme durumu görünür. İndirme tamamlanınca sonraki mesajlar model bellekteyken yanıtlanır; sayfa yeniden açıldığında model dosyaları yerel tarayıcı önbelleğinden kullanılabilir.

## Veri ve API

Sohbet mesajları tarayıcı içindeki WebLLM modeline verilir; AI yanıtı üretmek için uygulama sunucusuna veya bir AI sağlayıcısına gönderilmez. WebLLM yazılımı CDN'den, model dosyaları ise model barındırma kaynağından indirilir. Uygulama sohbet geçmişini bu sekmenin belleğinde tutar; sohbeti yenilemek veya kapatmak geçmişi temizler.

Node sunucusunda sağlık denetimi için `/healthz` bulunur. Eski `/api/chat` OpenAI-uyumlu proxy yolu geriye dönük uyumluluk için durur, ancak sohbet arayüzü bunu kullanmaz ve `LLAMA_API_URL` ayarı gerekmez.

## Docker

Docker imajı proje kökünden oluşturulabilir. Web service `3000`/`$PORT` portundan statik uygulamayı sunar. Sunucuya GPU bağlamak gerekmez; inference tarayıcıda çalışır. HTTPS'i hosting platformu sağlar.
