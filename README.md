# SeroDr v2.0.3

Herdr için sıfırdan temizlenmiş, bağımsız ve tamamen Türkçe iki düzen (`sero-herdr` ve neon `sero-90s`), tema paketi ve `sero-*` modül koleksiyonu.

## Kurulum (macOS)

`SeroDr-Kur.command` dosyasına çift tıklayın veya terminalden çalıştırın:

```sh
./SeroDr-Kur.command
```

Betik mevcut ayarları `~/.serodr-backups/` altına yedekler, `sero-herdr` ve `sero-90s` düzenlerini, temaları, yazı tiplerini (`fonts/`), `sero-*` modüllerini, `programs.json` ve `bin/` araçlarını (`~/.local/bin`) kurar.

## Kurulum (Windows)

`SeroDr-Kur.bat` dosyasına çift tıklayın. Tek dosyadır: kurulum kodu (PowerShell) dosyanın içine gömülüdür, ayrı bir `.ps1` ya da Python gerekmez.

- Hedef: `%USERPROFILE%\.config\herdr-app` (`HERDR_APP_HOME` ile değiştirilebilir)
- Yedek: `%USERPROFILE%\.serodr-backups\`
- `bin\*.ps1` araçları `%USERPROFILE%\.local\bin` altına, her biri için bir `.cmd` kısayoluyla kurulur; klasör kullanıcı PATH'ine eklenir.
- Kısayollar: SeroBetterSetting `Ctrl+Shift+,` (Windows'ta Ctrl+Alt, AltGr olduğu için kullanılmaz), düzen değiştir `Ctrl+Shift+L`.

Kökteki `settings.json`, terminal kontrastı için `minimum_contrast: 4.5` ayarını içerir. Kurucu mevcut `settings.json` dosyasını yedekler ve yalnız bu ayarı birleştirir; diğer ayarları ve daha yüksek kontrast değerlerini korur. Ayar birleştirme için Python 3 gerekir.

Sol listedeki **Yeni Oturum** düğmesi yalnız **Yeni Alan**, **Yeni Çalışma Ağacı** ve **Çalışma Ağacı Aç** seçeneklerini gösterir. Ajan seçimi üst sekme çubuğundaki **+** menüsünde kalır. Ayrı `SeroDr-Chat` paketi bu kurulumun kapsamına girmez.

## Durumu taşıma (SeroDr-Durum)

Kenar çubuğu/panel boyutları, açık düzen, filtreler, alan simgeleri, sabitlemeler, panel tercihleri ve pencere boyutu kurulumla gelmez; kullanırken oluşur. Bunları taşımak için:

- macOS: `SeroDr-Durum.command`, Windows: `SeroDr-Durum.bat` (çift tıkla)
- **1) Yedekle** → durum bu klasördeki `durum/` içine yazılır (klasörle birlikte taşınır; eski yedek `~/.serodr-backups/` altına alınır)
- **2) Geri yükle** → Herdr kapalıyken uygulanır; mevcut durum önce `~/.serodr-backups/durum-oncesi-*` altına yedeklenir

Sıra: eski makinede Yedekle → SeroDr klasörünü taşı → yeni makinede `SeroDr-Kur` → Herdr'i kapat → `SeroDr-Durum` ile Geri yükle. Alanların kendisi, sekmeler ve terminaller herdr-core'da yaşadığı için taşınmaz.

## Düzenler ve temalar

| Düzen | Açık tema | Koyu tema |
|---|---|---|
| `sero-herdr` | Sero Light | Sero Dark |
| `sero-90s` | Sero 90s Light | Sero 90s Dark |

`sero-90s`, [Lisa](https://www.billyhunt.com/design-systems/lisa/) tasarım dilinden uyarlanmış neon görünümdür: üstte altı renkli şerit, 3px siyah kenarlar, duruma göre renklenen hap satırlar (çalışıyor lila, onay bekliyor pembe, bitti yeşil, boşta camgöbeği), sarı hover, Bungee Shade başlık, Nunito arayüz ve Comic Shanns Mono terminal yazı tipi (Türkçe harfler tam). Sol kenar çubuğu ve sağ panel sürüklenerek genişletilir. Aynı `sero-*` modülleri iki düzende de çalışır; Lisa tarzı yalnız Sero 90s temalarında çizilir. Alt durum çubuğu `lisa-workspace-status` modülüdür.

Yazı tipleri Herdr açılışta yüklendiği için kurulumdan sonra Herdr'i yeniden başlatın. Lisanslar `fonts/` içindedir (SIL OFL ve MIT).

## Modüller

- `sero-chrome` — Sol kenar çubuğu (başlık, arama, `SeroBetterSetting`, `Herdr Ayarları`, `Sero Browser`, `Sero Boss`, `Sero Panel`, `Sero Satranç`, `Karala-Sero`, `Makine ekle`, Herdr varsayılan düzen gizleyici)
- `sero-spaces` — Sol alanlar listesi (manuel sıra, En üste taşı, Finder'da aç, onay bekleyen kırmızı pulse)
- `sero-agents` — Türkçe ajan listesi (öncelik / alana göre gruplama, sabitleme)
- `sero-tabs` — Üst sekme çubuğu (son sekme kapanınca space kapanmaz, `Dosyalar`, `Beceriler`, `Komutlar`, `sero-scripts` düğmesi)
- `sero-pane` — Türkçe panel başlığı ve dönen çalışma simgesine tıklayınca açılan canlı arka plan işlem izleyici (araç akışı, alt ajanlar, süreç ağacı, canlı çıktı, pencereye sabitleme)
- `sero-scripts` — Hızlı proje script çalıştırıcı
- `sero-filetree` — Türkçe dosya ağacı (`Ağaç / Son / Değişen`, Git özeti, boyut/tarih, kendi Material ikonları)
- `sero-mcpskill` — Sağ panelde Beceriler ve MCP yönetimi
- `sero-slashcommands` — Aktif CLI'ye göre otomatik gelen 200+ slash komutu, her CLI için ayrı favoriler, Kopyala ve Enter'sız sohbete ekleme
- `sero-alerts` — Türkçe ajan bildirimleri (onay bekliyor / tamamlandı)
- `sero-better-setting` — Modüller (korumalılar dahil anlık Gizle / Göster + Tümünü Göster), Temalar (+ Herdr varsayılan düzen anahtarı), mod ayarları ve **Oturum Yedeği** (`~/.serodr-backups/`)
- `sero-boss` — Türkçe piksel ajan ofisi (alt çubuk penceresi + ayarlardan isteğe bağlı sol alt veya sağ alt panel). [Kullanım](mods/sero-boss/README.md)
- `sero-browser` — Sol alttaki dünya simgesinden açılan Türkçe ajan tarayıcıları penceresi; canlı izleme ve kullanıcı kontrolü. [Kullanım](mods/sero-browser/README.md)
- `sero-lichess` — Alt çubuktaki at simgesinden açılan Türkçe Lichess istemcisi (`Bulmaca`, `TV`, `Oyna`)
- `karala-sero` — Sol alt çubuktan açılıp kapanan kalıcı karalama defteri; AI cevaplarını panodan ekleyip derleme, Markdown önizleme, kopyalama, aktif AI sohbetine yapıştırma (pencere kapansa bile `Defteri Temizle` diyene kadar içerik korunur)
- `sero-reader` — Markdown ve kod dosyalarını sözdizimi renklendirmesiyle Herdr içinde açan okuyucu
- `sero-term-menu` — Terminalde seçili dosyayı `Sero Okuyucu` ile açan Türkçe sağ-tık menüsü
- `sero-space-menu` — Türkçe Yeni Alan / Çalışma Ağacı menüsü

## Kısayollar

- `Cmd+Alt+,` — SeroBetterSetting
- `Cmd+Shift+L` — Düzen değiştir (`sero-herdr` ↔ `sero-90s`); kurulum sonunda `sero-90s` açılır

## Geliştirici

- **Sercan ÖZDEMİR** (@BeNKaYS) — Bilişim Teknolojileri Öğretmeni
- GitHub: https://github.com/BeNKaYS

## DeepSeek — OpenCode

Herdr ajan menüsündeki **DeepSeek Flash**, `deepseek-agent` başlatıcısıyla OpenCode V2'de açılır. Claude Code başlatılmaz. Anahtar `DEEPSEEK_API_KEY` ortam değişkeninden veya `~/.local/share/ai-quotas/deepseek.key` dosyasından okunur; ayar dosyasına veya komut satırına yazılmaz.

Varsayılan model `deepseek/deepseek-flash`; `deepseek-pro`, `deepseek/deepseek-v4-pro` seçer. Başlatıcı `--standalone` ile özel OpenCode sunucusu kullanır ve yalnız bu sürece `permissions: [{"action":"*","resource":"*","effect":"allow"}]` ayarını geçirir. Genel OpenCode ve Claude izin dosyaları değiştirilmez. Proje/ajan talimatları ve üst düzey politikalar ayrıca geçerlidir.

Önceden açılmış Claude sohbetleri otomatik taşınmaz. Yeni oturum için üst sekme çubuğundaki **+ → DeepSeek Flash** seçilir. CLI kullanımı: `deepseek-agent`, `deepseek-agent run "görev"`, `deepseek-pro`.

Kaynaklar: [OpenCode sağlayıcı ayarları](https://opencode.ai/docs/providers/), [OpenCode izinleri](https://opencode.ai/docs/permissions/), [DeepSeek API](https://api-docs.deepseek.com/).
