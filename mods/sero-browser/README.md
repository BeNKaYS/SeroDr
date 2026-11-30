# Sero Browser

Ajanların `agent-browser` ile açtığı Chrome oturumlarını Herdr içinde canlı izleyen ve gerektiğinde fare/klavye kontrolünü kullanıcıya veren Türkçe modül.

## Açma

SeroDr sol alt çubuğundaki dünya simgesine tıkla. Komut paletinden **Sero Browser — Ajan Tarayıcıları** da seçilebilir. Herhangi bir genel kısayol değiştirilmez.

Kartlar bu bilgisayar ve Herdr'e bağlı makineler altında gruplanır. Karta tıklamak oturumu ayrı pencerede açar; kart üzerindeki sekme simgesi oturumu Herdr sekmesine taşır.

## Kontroller

- **İzle:** varsayılan; yalnız canlı görüntüyü gösterir.
- **Kontrol Et:** fare, kaydırma ve klavye girdisini tarayıcıya gönderir.
- **Geri / İleri / Yenile**, adres çubuğu ve sekmeler: ilgili tarayıcı oturumunu yönetir.
- **Kendi tarayıcında aç:** sayfanın adresini varsayılan tarayıcıda açar. Uzak makinenin localhost adresi için geçici SSH tüneli kullanılır.
- **Oturumu Sonlandır:** onay ister; ajan tarafındaki tarayıcıyı da kapatır.
- **İşlemler:** son 30 işlemi gösterir. Yazılan metinler ve çalıştırılan betik gövdeleri işlem günlüğüne eklenmez.

## Gereksinimler

macOS veya Linux, Herdr ve herdr-core; tarayıcıyı çalıştıran makinede Chrome ve `agent-browser`. Mod, agent-browser 0.41 akış protokolünden uyarlanmıştır. Windows desteklenmez. Uzak makineler için parolasız SSH ve Herdr bağlantısı gerekir.

Bu mod tarayıcı otomasyon motorunu kurmaz veya ajan becerilerini kendiliğinden değiştirmez. `agent-browser open <adres>` ile açılan oturumlar görünür; normal Chrome pencereleri kendiliğinden listelenmez. Bu makineye agent-browser 0.41.0 kuruldu. Denemede mevcut Google Chrome çalıştırıcısı kullanıldı; başka bilgisayarda agent-browser ve Chrome ayrıca kurulmalıdır.

## Ayarlar

**SeroBetterSetting → Sero Browser** altında makineler, tarama aralığı ve görüntü hızları düzenlenir. Varsayılanlar: tüm bağlı makineler, 4 saniyede bir tarama, kartlarda 1 kare/sn, oturum penceresinde 15 kare/sn. Özel SSH hedefleri `settings.js` içindeki `ssh` alanında tanımlanabilir.

## Çalışma kapsamı

Oturum bulmak için yerel/uzak `sh`, makine listesi ve geçici tüneller için `hc` ve `ssh` çalıştırır. Agent-browser durum klasörlerini okur. Görüntü bağlantısı yalnız `127.0.0.1` üzerinden kurulur; uzak akışlar SSH ile taşınır.

Görüntü önbelleği `mods/sero-browser-frames/`, bağlantı kayıtları `data/sero-browser/` altındadır. Önbellek eski kareleri temizler. Görünmeyen oturumların görüntü akışı durdurulur; oturum taraması devam edebilir. Paylaşılan bilgisayarda diğer yerel kullanıcılar yayın portuna erişebilir; gerekiyorsa tarama kapsamını sınırla.

Arayüz, modun kendi durum/hata mesajları ve işlem adları Türkçedir. Sayfa başlıkları, web içeriği, oturum/makine adları ve dış programların ham teşhis çıktıları geldikleri biçimde korunur.

## Kurulum ve durum

Kaynak `SeroDr/mods/sero-browser` içindedir. `SeroDr-Kur.command` bu modülü ve dünya simgesini içeren SeroDr çubuğunu kurar. Mevcut SeroDr kurucusu tüm paketi kopyalar; yalnız tarayıcı modülüne özel bir kurucu değildir. SeroDr-Chat bu değişikliğin dışında tutuldu.

2026-11-30: JavaScript sözdizimi ve JSON kontrolleri geçti. `sero-browser` ve `sero-chrome` için `herdr-app check` başarılı. Mod ve dünya düğmesi canlı Herdr’e kuruldu; önceki çubuk `~/.config/herdr-app/backups/sero-browser-20261130-211334/` altında yedeklendi. Ayrı test oturumundaki yerel sayfanın keşfi, kart görüntüsü ve oturum penceresindeki canlı görüntüsü ekrandan doğrulandı. Uzak makine/SSH ve tüm fare-klavye etkileşimleri ayrıca sınanmadı.

## Kaynak ve lisans

[DeevsDeevs/deevs-herdr-kit — agent-browser](https://github.com/DeevsDeevs/deevs-herdr-kit/tree/main/agent-browser). İncelenen mod ağacı: `700e4494f30683a7ff6be891d86948f0ec55f23b`.

Özgün MIT lisansı `LICENSE`, Lucide ikonlarının lisansı `LICENSE-Lucide.txt` içinde korunmuştur. Uyarlamada mod/veri/önbellek isimleri ayrıldı, Türkçe metinler ve SeroBetterSetting ayar şeması eklendi. Agent-browser durum dosyaları ile tarayıcı/CDP protokol kimlikleri değiştirilmedi.
