# Sero Boss

Herdr ajanlarını piksel bir ofiste gösteren Türkçe modül. Çalışan ajanlar masalarında çalışır; biten işler, bekleyen onaylar ve hatalar karakterin tepkisini değiştirir. Masaya tıklamak ilgili ajana geçer.

## Kullanım ve yerleşim

Sol alt çubuktaki robot simgesi Sero Boss penceresini açar/kapatır. Penceredeki × düğmesi kapatır. Başlığa tıklamak Türkçe tanıtımı başlatır/durdurur; AYAR görünüm ve yerleşim seçeneklerini açar.

SeroBetterSetting → Sero Boss → Yerleşim:
- **Yalnız açılır pencere:** varsayılan; kenar çubuğunda yer kaplamaz.
- **Sol alt panel ve açılır pencere:** Ajanlar listesinin altında, alt çubuğun üstünde panel gösterir. Robot simgesi ayrıca pencere açar.

Panel varsayılan 300 px yüksekliğindedir; ayarlardan 240–500 px seçilebilir. Paneldeki _ düğmesi 30 px şeride küçültür, + eski yüksekliğe döndürür. Yerleşim ayarları yalnız SeroDr düzenindeki sero-boss-panel bloğunu yönetir; başka düzenlere panel eklemez.

Zemin, konuşma/işlem balonları, hayvanlar, kaos ve geliştirici görünümü hem modun AYAR bölümünden hem SeroBetterSetting’den değişir; tek kaynak mod.json settings alanıdır. Türkçe harfler için sistemin Menlo yazı tipi kullanılır. Ajanların kendi proje, dosya, program ve görev adları değiştirilmez.

## Veri ve çalışma kapsamı

Herdr’in ajan durumlarını kullanır; yaklaşık 10 saniyede bir hc ls/get ile arka plan ajanlarını ve sürelerini okur. Ağ servisine veya model API’sine istek atmaz. Gizli sol panel ve görünmeyen Herdr penceresi sorguları/zamanlayıcı güncellemelerini duraklatır. Animasyonlar GPUI ile çizilir.

Claude Code hook’ları kurulmadı; Codex, OpenCode ve Claude’un Herdr’e bildirdiği temel durumlar izlenir. Ayrıntılı işlem ve yayın olayları ancak bu olaylar modun komutlarına ayrıca bağlanırsa görünür. Gerçek görev başlığı yoksa uydurma bir işlem yerine “Görev sürüyor” yazar.

Görünüm ayarları mods/sero-boss/mod.json, çalışma durumu modun localStorage alanında tutulur. SeroDr-Chat bu paketin dışındadır.

## Durum

Kaynak uyarlaması hazırlandı. JavaScript/Herdr kontrolleri, canlı kurulum ve yerleşim geçişi denemeleri için kullanıcı onayı bekleniyor.

## Kaynak ve lisans

https://github.com/funny-it-worked-last-time-gsv/herdr-sit-and-watch/tree/main/sitandwatch
İncelenen commit: dfb381dc5191a2c4a888e372527d360671dfb7bb.
Özgün MIT lisansı LICENSE içinde; PxPlus font lisansı fonts/LICENSE-PxPlus.txt içinde korunur. Piksel çizimler ve davranış kuralları bu kaynaktan uyarlanmıştır; konuşmalar Türkçeleştirilmiş, yerleşim ve ayar bağlantısı eklenmiştir.
