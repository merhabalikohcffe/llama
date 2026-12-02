# LLaMA Sohbet

Türkçe, mobil uyumlu bir chat arayüzü ve sunucu tarafı OpenAI uyumlu API köprüsü. Model ağırlıkları bu web uygulamasına dahil değildir.

## Başlatma

Node.js 20+ gerekir. Projede runtime bağımlılığı yoktur:

```bash
npm start
```

Uygulama `http://localhost:3000` adresinde açılır. Yapılandırma olmadan arayüz yüklenir ve modelin bağlı olmadığı belirtilir.

## LLaMA endpoint'ini bağlama

Uygulama bir OpenAI-uyumlu `POST /v1/chat/completions` endpoint'ine istek gönderir. Endpoint URL'si tüm path'i içermelidir:

```bash
LLAMA_API_URL=http://localhost:8000/v1/chat/completions
LLAMA_API_KEY=          # Gerekliyse; yalnızca sunucu ortamında saklayın
LLAMA_MODEL=llama-2
npm start
```

Değerleri hosting platformunun server-side environment variables/secrets ayarlarına girin; `.env` dosyasını, API anahtarını veya model ağırlıklarını GitHub'a commit etmeyin. `GET /api/status` yalnızca endpoint'in ayarlı olup olmadığını ve model etiketini verir; gizli URL/anahtar değerini döndürmez. `GET /healthz` hosting sağlık denetimi içindir.

Bu GitHub deposundaki Llama 2 kaynak kodu tek başına çalışan bir HTTP servisi değildir. Repo README'sindeki yönergelere göre ayrıca erişim izni verilmiş checkpoint dosyaları ve tokenizer edinilmeli, GPU/CUDA destekli inference sürecini başlatmalı ve onu OpenAI uyumlu bir API katmanıyla sunmalısınız. Ağırlıklar Meta/Hugging Face erişim iznine tabidir. Her hosting platformunda GPU, bellek, saklama alanı ve süre limitlerini ayrıca karşılamanız gerekir.

## Render veya Docker

Docker imajı proje kökünden oluşturulabilir. Web service portu `3000`/`$PORT` üzerinden dinler. Render'da runtime secret olarak `LLAMA_API_URL` ve gerekiyorsa `LLAMA_API_KEY` ekleyin; build loglarına değerleri yazdırmayın. Dockerfile web arayüzü/API köprüsünü çalıştırır, LLaMA modelini değil.
