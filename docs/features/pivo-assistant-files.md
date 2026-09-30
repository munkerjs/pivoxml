# Pivo Asistan: model seçimi ve dosyalar

Sohbetin mesaj alanında model seçimi, kısa/standart/detaylı yanıt ve dosya ekleme bulunur. Seçenekler aktif global model kataloğundan, tenant'ın Araçlar → Yapay Zekâ entegrasyonlarında anahtarı bulunan OpenAI, Anthropic ve Gemini sağlayıcılarıyla sınırlanır. Genel varsayılan değişmez. Her gönderimde modelin aktifliği ve tenant anahtarı sunucuda tekrar doğrulanır. Anahtarlar istemciye gönderilmez.

## Dosyalar

- TXT, MD, CSV ve JSON: UTF-8 metin.
- PDF: seçilebilir metin, en fazla 50 sayfa; OCR yapılmaz.
- DOCX: belge gövdesindeki metin; XLSX: hücre koordinatları ve kayıtlı değerler. Gömülü görseller, biçimler ve hesaplanmamış formüller işlenmez. Eski DOC/XLS desteklenmez.
- PNG, JPG ve WEBP: görüntü girdisi olarak seçilen sağlayıcıya gönderilir. Seçilen modelin görüntü desteği gerekir.
- Mesaj başına 3 ek; sohbet genelinde en fazla 10 ek, 6 MB kaynak dosya ve 40.000 çıkarılmış metin karakteri. Görsel başına 2 MB. Office arşivleri açılmadan önce genişletilmiş boyut/üye sayısı sınırları kontrol edilir.
- Sınır aşıldığında metin sessizce kesilmez; kullanıcıdan dosyayı küçültmesi/yeni sohbet açması istenir.

Çıkarılmış metin/görseller `assistant_turns.context` içinde mevcut tenant RLS ve kullanıcı sahipliği altında tutulur. Her sonraki turda sohbetin ekleri model bağlamına katılır. İstemci geçmişine yalnız dosya adı, boyutu ve türü ile model etiketi gönderilir. Genel yükleme dizini veya herkese açık URL oluşturulmaz. Sohbet silindiğinde context da temizlenir; teknik kota kayıtları korunur.

Model, yanıt biçimi ve dosya içerik özetleri istek kimliği kontrolüne dahildir. Mesaj/dosya/model değişince yeni istek kimliği oluşturulur; ağ hatasında aynı mesaj ve ekler korunur. İş verisine erişim salt okunurdur.

## Yayın ve doğrulama

Yeni kod başlamadan `0148_assistant_context.sql` migration'ı uygulanmalıdır. Deploy hattı bunu otomatik yapar. Eski sohbetler nullable context ile uyumludur.

Doğrulama: web tarafında 30 test; PostgreSQL sohbet/kota testlerinde 15 test; model anahtarı seçimi testlerinde 4 test. Gerçek PDF metni, Office arşiv sınırı, tenant/kullanıcı sahipliği, eklerin silinmesi, yeniden deneme ve sağlayıcı görsel gövdeleri kapsanır. AI sağlayıcı çağrıları testlerde taklit edilir; ücretli canlı çağrı yapılmaz.

Sağlayıcı biçimleri: [OpenAI](https://developers.openai.com/api/docs/guides/images-vision), [Anthropic](https://platform.claude.com/docs/en/build-with-claude/vision), [Gemini](https://ai.google.dev/gemini-api/docs/image-understanding).
