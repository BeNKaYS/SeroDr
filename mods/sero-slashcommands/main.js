// Sero Komutlar: Sağ panelde aktif ajanın tüm slash komutlarını Türkçe açıklamalarıyla listeler.
// Satıra tıklayınca Enter göndermeden odaklanan sohbete yapıştırır; sağdaki Kopyala butonu panoya alır.
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { agents, terminals, panes, focused, run, hc, notify, theme } from "herdr";

const CATALOG = {
  antigravity: {
    id: "antigravity",
    short: "AGY",
    label: "Antigravity",
    groups: [
      {
        title: "Planlama ve Çalışma Modları",
        items: [
          { cmd: "/plan", desc: "Görevi uygulamadan önce detaylı Uygulama Planı çıkarır" },
          { cmd: "/task", desc: "Çok adımlı görev listesi oluşturur ve ilerlemeyi takip eder" },
          { cmd: "/review", desc: "Yapılan değişikliklerin özetini ve doğrulama raporunu üretir" },
          { cmd: "/mode", desc: "Çalışma modları arasında geçiş yapar (Planning, Execution, Verification)" },
          { cmd: "/fast", desc: "Küçük işleri plan aşamasız hızlıca yapar" },
          { cmd: "/goal", desc: "Uzun işi bitene kadar otonom yürütür" },
          { cmd: "/grill-me", desc: "Başlamadan soru-cevapla tasarımı netleştirir" },
          { cmd: "/boost", desc: "Derin düşünme ve sıkı doğrulama modu" },
          { cmd: "/btw", desc: "Ana akışı bozmadan hızlı yan soru sorar" },
        ],
      },
      {
        title: "Ajanlar, Tarayıcı ve Otomasyon",
        items: [
          { cmd: "/agents", desc: "Paralel çalışan alt ajanları ve görev dağılımını yönetir" },
          { cmd: "/teamwork", desc: "Büyük iş için çoklu ajan takımı kurar" },
          { cmd: "/swarm", desc: "Ortak panoda paralel ajan sürüsü başlatır" },
          { cmd: "/browser", desc: "Dahili tarayıcı ajanını başlatır veya durumunu gösterir" },
          { cmd: "/workflows", desc: "Kayıtlı otomatik iş akışı şablonlarını (.agent/workflows) çalıştırır" },
          { cmd: "/schedule", desc: "Tek seferlik zamanlayıcı veya cron kurar" },
          { cmd: "/learn", desc: "Düzeltmelerden ders çıkarıp kurala yazar" },
        ],
      },
      {
        title: "Oturum, Bağlam ve Değişiklikler",
        items: [
          { cmd: "/new", desc: "Yeni bir temiz görev/sohbet oturumu başlatır" },
          { cmd: "/clear", desc: "Mevcut ajan oturumunu ve geçici bağlamı temizler" },
          { cmd: "/compact", desc: "Sohbeti özetleyip bağlamda yer açar" },
          { cmd: "/context", desc: "Bağlam penceresi kullanımını ve açık dosya/artifact referanslarını gösterir" },
          { cmd: "/mention", desc: "Belirli bir dosya, klasör veya sembolü (@) bağlama dahil eder" },
          { cmd: "/diff", desc: "Çalışma alanında yapılan tüm kod değişikliklerini gösterir" },
          { cmd: "/undo", desc: "Ajanın son uyguladığı dosya değişikliklerini geri alır" },
          { cmd: "/history", desc: "Önceki ajan oturumlarına ve artifact geçmişine döner" },
          { cmd: "/resume", desc: "Eski konuşmalar arasında arama yapıp döner" },
          { cmd: "/fork", desc: "Konuşmayı buradan dallandırıp ayrı deneme açar" },
          { cmd: "/exit", desc: "Oturumdan çıkar" },
        ],
      },
      {
        title: "Ayarlar ve Araçlar",
        items: [
          { cmd: "/model", desc: "Aktif ajan motorunda kullanılacak modeli seçer" },
          { cmd: "/skills", desc: "Yüklü yerel beceri paketlerini (SKILL.md) listeler ve tetikler" },
          { cmd: "/mcp", desc: "Bağlı MCP sunucularını ve araçlarını yönetir" },
          { cmd: "/permissions", desc: "Terminal komutu ve tarayıcı otomasyonu onay kurallarını ayarlar" },
          { cmd: "/settings", desc: "Antigravity ajan ve arayüz ayarlarını açar" },
          { cmd: "/theme", desc: "Tema ve görünümü değiştirir" },
          { cmd: "/plugin", desc: "Eklentileri yönetir" },
          { cmd: "/agy-customizations", desc: "Kural, beceri ve hook rehberini açar" },
          { cmd: "/help", desc: "Kullanılabilir tüm AGY slash komutlarını ve kısayolları listeler" },
        ],
      },
      {
        title: "Özel Kısayollar",
        items: [
          { cmd: "/caveman", desc: "Kısa, özlü yanıt modunu açar" },
          { cmd: "/ponytail", desc: "En küçük yeterli çözüm modunu açar" },
          { cmd: "/serobeyinn-doktor", desc: "SeroBeyinn kasa sağlık kontrolü" },
          { cmd: "/serobeyinn-guncelle", desc: "SeroBeyinn sürüm güncelleme" },
        ],
      },
    ],
  },
  claude: {
    id: "claude",
    short: "Claude",
    label: "Claude Code",
    groups: [
      {
        title: "Oturum ve Bağlam",
        items: [
          { cmd: "/init", desc: "Proje dizinini analiz eder ve kuralları içeren CLAUDE.md oluşturur" },
          { cmd: "/plan", desc: "Salt okunur planlama moduna geçer (dosya değiştirmeden plan çıkarır)" },
          { cmd: "/btw", label: "/btw <soru>", desc: "Ana bağlamı bozmadan ve çalışan görevi durdurmadan hızlı yan soru sorar" },
          { cmd: "/compact", label: "/compact [talimat]", desc: "Sohbet geçmişini özetleyerek bağlam penceresini küçültür" },
          { cmd: "/clear", desc: "Mevcut konuşma geçmişini tamamen sıfırlar" },
          { cmd: "/context", desc: "Bağlam penceresinin doluluk oranını ve nelerin yer kapladığını gösterir" },
          { cmd: "/resume", desc: "Kayıtlı geçmiş oturumları listeler ve seçilene geri döner" },
          { cmd: "/rename", desc: "Mevcut oturuma daha sonra kolay bulmak için özel isim verir" },
          { cmd: "/fork", desc: "Konuşmayı o noktadan dallandırarak bağımsız yeni bir oturum açar" },
          { cmd: "/rewind", desc: "Sohbeti ve dosya değişikliklerini önceki kontrol noktasına geri sarar" },
          { cmd: "/export", desc: "Sohbet geçmişini panoya kopyalar veya dosya olarak dışa aktarır" },
          { cmd: "/copy", desc: "Son yanıtı veya seçilen kod bloğunu sistem panosuna kopyalar" },
          { cmd: "/add-dir", label: "/add-dir <yol>", desc: "Çalışma dizini dışındaki ek klasörleri bağlam ve izin kapsamına ekler" },
          { cmd: "/exit", desc: "Oturumu sonlandırıp çıkar (/quit)" },
        ],
      },
      {
        title: "Model, Hız ve Kota",
        items: [
          { cmd: "/model", desc: "Aktif oturumdaki modeli (Sonnet, Opus, Haiku vb.) değiştirir" },
          { cmd: "/effort", label: "/effort <seviye>", desc: "Akıl yürütme derinliğini ayarlar (low, medium, high, max)" },
          { cmd: "/fast", desc: "Desteklenen modellerde yüksek hızlı çıktı modunu açar/kapatır" },
          { cmd: "/cost", desc: "Oturum boyunca harcanan token miktarını ve toplam maliyeti gösterir" },
          { cmd: "/stats", desc: "Günlük kullanım istatistiklerini, serileri ve model tercihlerini gösterir" },
          { cmd: "/usage", desc: "Plan bazlı kullanım limitlerini ve kalan kotayı gösterir" },
          { cmd: "/extra-usage", desc: "Limitler dolduğunda ek kullanım (extra usage) kotasını etkinleştirir" },
        ],
      },
      {
        title: "İnceleme, Ajanlar ve Araçlar",
        items: [
          { cmd: "/review", desc: "Mevcut Git değişikliklerini (PR/diff) kod kalitesi açısından inceler" },
          { cmd: "/pr-comments", desc: "Mevcut daldaki GitHub Pull Request yorumlarını çeker" },
          { cmd: "/security-review", desc: "Bekleyen kod değişikliklerinde güvenlik açıklarını tarar" },
          { cmd: "/insights", desc: "Geçmiş oturumlardan kullanım analizi ve iyileştirme raporu üretir" },
          { cmd: "/memory", desc: "Kalıcı hafıza dosyalarını (CLAUDE.md) düzenlemek üzere açar" },
          { cmd: "/agents", desc: "Özel alt ajanları (subagents) oluşturur ve yönetir" },
          { cmd: "/skills", desc: "Yüklü SKILL.md becerilerini listeler ve çağırır" },
          { cmd: "/mcp", desc: "Bağlı MCP sunucularını listeler ve yönetir" },
          { cmd: "/plugin", desc: "Eklenti pazarını açar, eklenti yükler veya kaldırır" },
          { cmd: "/hooks", desc: "Araç çağrılarından önce/sonra çalışacak otomatik kabuk komutlarını yönetir" },
          { cmd: "/tasks", desc: "Arka planda çalışan görevleri ve bash işlemlerini yönetir (/bashes)" },
          { cmd: "/schedule", desc: "Zamanlanmış veya tekrarlayan arka plan görevlerini yönetir" },
        ],
      },
      {
        title: "İzinler, Arayüz ve Sistem",
        items: [
          { cmd: "/permissions", desc: "Araç ve bash komutları için onay kurallarını yönetir (/allowed-tools)" },
          { cmd: "/sandbox", desc: "Dosya ve ağ izolasyonu (sandbox) ayarlarını yapılandırır" },
          { cmd: "/ide", desc: "VS Code veya JetBrains IDE entegrasyonunu bağlar/yönetir" },
          { cmd: "/desktop", desc: "Mevcut terminal oturumunu Claude Desktop uygulamasına aktarır" },
          { cmd: "/remote-control", desc: "Oturuma mobil veya web üzerinden uzaktan erişim bağlantısı açar" },
          { cmd: "/color", label: "/color <renk>", desc: "Paralel oturumları ayırt etmek için terminal üst çubuk rengini değiştirir" },
          { cmd: "/theme", desc: "Arayüz renk temasını değiştirir" },
          { cmd: "/vim", desc: "Giriş alanında Vim tuş kısayollarını açar/kapatır" },
          { cmd: "/keybindings", desc: "Klavye kısayolları yapılandırma dosyasını açar" },
          { cmd: "/terminal-setup", desc: "Shift+Enter ve bildirimler için terminal ayarlarını yapılandırır" },
          { cmd: "/config", desc: "Tema, bildirim ve otomatik sıkıştırma ayarlarını yönetir (/settings)" },
          { cmd: "/doctor", desc: "Kurulum, kimlik doğrulama ve yapılandırma sağlığını denetler" },
          { cmd: "/status", desc: "Aktif hesap, model, sürüm ve bağlantı durumunu gösterir" },
          { cmd: "/release-notes", desc: "Kurulu sürümün değişiklik günlüğünü gösterir" },
          { cmd: "/login", desc: "Anthropic Console veya Claude Pro/Max hesabına giriş yapar" },
          { cmd: "/logout", desc: "Aktif Claude oturumundan çıkış yapar" },
          { cmd: "/upgrade", desc: "Hesap planını yükseltme ekranını açar" },
          { cmd: "/bug", desc: "Anthropic ekibine oturum dökümüyle hata raporu gönderir" },
          { cmd: "/help", desc: "Tüm yerleşik ve özel slash komutlarını listeler" },
        ],
      },
    ],
  },
  codex: {
    id: "codex",
    short: "Codex",
    label: "Codex CLI",
    groups: [
      {
        title: "Oturum ve Bağlam",
        items: [
          { cmd: "/init", desc: "Proje kök dizininde ajan talimatlarını içeren AGENTS.md oluşturur" },
          { cmd: "/plan", desc: "Kod yazmadan önce adım adım uygulama planı oluşturma moduna geçer" },
          { cmd: "/compact", desc: "Konuşma geçmişini özetleyerek bağlam alanını boşaltır" },
          { cmd: "/new", desc: "Mevcut oturumu kapatıp temiz bir yeni oturum başlatır" },
          { cmd: "/resume", desc: "Geçmiş oturumları listeler ve kaldığı yerden devam ettirir" },
          { cmd: "/fork", desc: "Mevcut sohbeti o noktadan dallandırarak paralel oturum açar" },
          { cmd: "/mention", desc: "Sohbete belirli bir dosya veya klasörü bağlam olarak ekler" },
          { cmd: "/copy", desc: "Son asistan yanıtını panoya kopyalar" },
          { cmd: "/clean", desc: "Çalışma alanındaki geçici durumları temizler" },
          { cmd: "/clear", desc: "Terminal ekranını ve mevcut bağlamı temizler" },
          { cmd: "/exit", desc: "Codex CLI oturumundan çıkar (/quit)" },
        ],
      },
      {
        title: "Kod, Ajanlar ve Araçlar",
        items: [
          { cmd: "/diff", desc: "Çalışma dizininde yapılan Git değişikliklerini gösterir" },
          { cmd: "/review", desc: "Yapılan değişiklikler veya seçilen commit'ler için kod incelemesi yapar" },
          { cmd: "/collab", desc: "İşbirliği / çoklu ajan modları arasında geçiş yapar" },
          { cmd: "/agent", desc: "Çalışan aktif alt ajanlar arasında geçiş yapar ve durumlarını inceler" },
          { cmd: "/ps", desc: "Arka planda çalışan uzun süreli terminal işlemlerini listeler" },
          { cmd: "/skills", desc: "Yüklü ajan yeteneklerini (SKILL.md) listeler ve yönetir" },
          { cmd: "/mcp", desc: "Yapılandırılmış MCP sunucularını ve araçlarını listeler" },
          { cmd: "/apps", desc: "Bağlı harici uygulamaları ve entegrasyonları yönetir" },
        ],
      },
      {
        title: "Model, İzinler ve Sistem",
        items: [
          { cmd: "/model", desc: "Kullanılan OpenAI modelini ve akıl yürütme seviyesini seçer" },
          { cmd: "/approvals", desc: "Onay ve sandbox modunu değiştirir (read-only, auto, full-access)" },
          { cmd: "/permissions", desc: "/approvals ile aynı şekilde izin politikalarını yönetir" },
          { cmd: "/personality", desc: "Ajanın iletişim üslubunu (pragmatik, dostane vb.) ayarlar" },
          { cmd: "/experimental", desc: "Deneysel (beta) özellikleri açıp kapatma menüsünü açar" },
          { cmd: "/debug-config", desc: "Aktif config.toml ayarlarının nasıl çözümlendiğini gösterir" },
          { cmd: "/status", desc: "Aktif model, onay politikası, token kullanımı ve oturum ID'sini gösterir" },
          { cmd: "/logout", desc: "Aktif OpenAI oturumunu kapatır" },
          { cmd: "/feedback", desc: "OpenAI ekibine hata veya geri bildirim gönderir" },
        ],
      },
    ],
  },
  opencode: {
    id: "opencode",
    short: "OpenCode",
    label: "OpenCode",
    groups: [
      {
        title: "Oturum ve Geçmiş",
        items: [
          { cmd: "/init", desc: "Projeyi tarar ve AGENTS.md yapılandırma dosyasını oluşturur" },
          { cmd: "/new", desc: "Yeni bir temiz sohbet oturumu başlatır" },
          { cmd: "/sessions", desc: "Kayıtlı oturumlar arasında geçiş yapar" },
          { cmd: "/rename", desc: "Aktif oturumun başlığını değiştirir" },
          { cmd: "/undo", desc: "Son mesajı ve o adımdaki tüm dosya değişikliklerini geri alır" },
          { cmd: "/redo", desc: "/undo ile geri alınan işlemi yeniden uygular" },
          { cmd: "/timeline", desc: "Belirli bir mesaj noktasına atlayıp o noktadan yeniden dallanır" },
          { cmd: "/compact", desc: "Sohbet geçmişini özetleyerek bağlam boyutunu küçültür" },
          { cmd: "/review", desc: "Çalışma dizinindeki değişiklikler veya commit için kod incelemesi yapar" },
          { cmd: "/share", desc: "Mevcut oturumu paylaşılabilir bir bağlantıya dönüştürür" },
          { cmd: "/unshare", desc: "Paylaşılan oturum bağlantısını iptal eder" },
          { cmd: "/export", desc: "Sohbet geçmişini Markdown dosyası olarak dışa aktarır" },
          { cmd: "/copy", desc: "Son yanıtı panoya kopyalar" },
          { cmd: "/clear", desc: "Ekranı temizler" },
          { cmd: "/exit", desc: "OpenCode arayüzünden çıkar (/quit)" },
        ],
      },
      {
        title: "Model, Araçlar ve Görünüm",
        items: [
          { cmd: "/models", desc: "Bağlı sağlayıcılardaki modeller arasında geçiş yapar" },
          { cmd: "/agents", desc: "Ajan modları arasında geçiş yapar (build: kodlama, plan: salt okunur)" },
          { cmd: "/connect", desc: "Yeni bir API anahtarı veya model sağlayıcısı bağlar" },
          { cmd: "/mcps", desc: "MCP sunucularını tek tek açıp kapatma menüsünü açar" },
          { cmd: "/commands", desc: "Tanımlı tüm özel komutları ve kaynak dosyalarını listeler" },
          { cmd: "/skills", desc: "Yüklü beceri (skill) dosyalarını görüntüler" },
          { cmd: "/status", desc: "Bağlı MCP sunucuları, LSP durumları ve biçimlendiricileri gösterir" },
          { cmd: "/thinking", desc: "Modelin akıl yürütme bloklarını gösterir/gizler" },
          { cmd: "/details", desc: "Araç çağrılarının detaylı çıktılarını gösterir/gizler" },
          { cmd: "/timestamps", desc: "Mesajların yanındaki zaman damgalarını açar/kapatır" },
          { cmd: "/themes", desc: "Terminal arayüzü renk temasını değiştirir" },
          { cmd: "/editor", desc: "Uzun istemler yazmak için harici metin düzenleyiciyi ($EDITOR) açar" },
          { cmd: "/help", desc: "Kullanılabilir tüm komutları ve kısayolları listeler" },
        ],
      },
    ],
  },
  gemini: {
    id: "gemini",
    short: "Gemini",
    label: "Gemini CLI",
    groups: [
      {
        title: "Oturum ve Bağlam",
        items: [
          { cmd: "/init", desc: "Proje dizinini analiz edip bağlam dosyası (GEMINI.md) oluşturur" },
          { cmd: "/plan", desc: "Değişiklik yapmadan salt okunur planlama moduna geçer" },
          { cmd: "/clear", desc: "Ekranı ve mevcut konuşma geçmişini temizler" },
          { cmd: "/compress", desc: "Konuşma geçmişini özetleyerek token kullanımını azaltır" },
          { cmd: "/memory", desc: "Bağlam hafızasını yönetir (/memory show, add, refresh)" },
          { cmd: "/restore", desc: "Checkpointing aktifse dosyaları önceki anlık görüntüye geri döndürür" },
          { cmd: "/chat", desc: "Sohbet oturumlarını kaydeder, yükler veya listeler (save, resume, list)" },
          { cmd: "/copy", desc: "Son üretilen yanıtı doğrudan sistem panosuna kopyalar" },
          { cmd: "/directory", label: "/directory (/dir add)", desc: "Çalışma alanına ek dizinler dahil eder" },
          { cmd: "/quit", desc: "Gemini CLI'dan çıkar (/exit)" },
        ],
      },
      {
        title: "Araçlar ve Eklentiler",
        items: [
          { cmd: "/tools", desc: "Aktif dahili ve harici araçları listeler" },
          { cmd: "/mcp", desc: "Bağlı MCP sunucularını ve durumlarını görüntüler" },
          { cmd: "/extensions", desc: "Yüklü Gemini CLI eklentilerini listeler" },
          { cmd: "/skills", desc: "Yüklü ajan becerilerini (SKILL.md) listeler ve yönetir" },
          { cmd: "/hooks", desc: "Olay tabanlı otomatik çalışan hook yapılandırmalarını yönetir" },
          { cmd: "/policies", desc: "Araç ve komut onay politikalarını görüntüler" },
          { cmd: "/shells", desc: "Arka planda açık kalan interaktif kabuk oturumlarını listeler" },
          { cmd: "/ide", desc: "VS Code veya desteklenen IDE bağlantısını kurar/yönetir" },
        ],
      },
      {
        title: "Ayarlar ve Sistem",
        items: [
          { cmd: "/auth", desc: "Google hesabı (OAuth) veya Gemini API anahtarı ile giriş ekranını açar" },
          { cmd: "/model", desc: "Kullanılan Gemini modelini değiştirir" },
          { cmd: "/settings", desc: "settings.json ayarlarını etkileşimli arayüz üzerinden düzenler" },
          { cmd: "/theme", desc: "CLI arayüzünün görsel temasını değiştirir" },
          { cmd: "/vim", desc: "Vim tuş bağlamalarını açar/kapatır" },
          { cmd: "/notifications", desc: "Uzun süren işlemler bittiğinde terminal bildirimlerini açar/kapatır" },
          { cmd: "/privacy", desc: "Veri toplama ve gizlilik ayarlarını görüntüler/değiştirir" },
          { cmd: "/stats", desc: "Oturum süresi, token tüketimi ve model istatistiklerini gösterir" },
          { cmd: "/about", desc: "Sürüm ve sistem bilgilerini gösterir" },
          { cmd: "/docs", desc: "Resmi Gemini CLI dokümantasyonunu tarayıcıda açar" },
          { cmd: "/bug", desc: "GitHub üzerinden hata bildirimi oluşturur" },
          { cmd: "/help", desc: "Tüm slash komutlarını listeler (/?)" },
        ],
      },
    ],
  },
  ollama: {
    id: "ollama",
    short: "Ollama",
    label: "Ollama",
    groups: [
      {
        title: "Oturum ve Model",
        items: [
          { cmd: "/help", desc: "Oturum içi kullanılabilir tüm komutları listeler (/?)" },
          { cmd: "/clear", desc: "Mevcut sohbet bağlamını (hafızasını) sıfırlar" },
          { cmd: "/bye", desc: "Model oturumunu kapatıp terminale döner (/exit)" },
          { cmd: "/save", label: "/save <isim>", desc: "Mevcut sohbet geçmişini ve ayarları yeni özel model olarak kaydeder" },
          { cmd: "/load", label: "/load <isim>", desc: "Başka bir yerel modele geçiş yapar" },
          { cmd: '"""', noSpace: true, desc: "Çok satırlı metin veya kod bloğu yapıştırmak için açılış/kapanışta kullanılır" },
        ],
      },
      {
        title: "Göster (/show)",
        items: [
          { cmd: "/show info", desc: "Aktif modelin parametre sayısı, mimari ve kuantizasyon bilgisini gösterir" },
          { cmd: "/show license", desc: "Modelin lisans metnini gösterir" },
          { cmd: "/show modelfile", desc: "Modelin Modelfile tanımını ekrana basar" },
          { cmd: "/show parameters", desc: "Aktif model parametrelerini (temperature, num_ctx vb.) listeler" },
          { cmd: "/show system", desc: "Modelin mevcut sistem istemini (system prompt) gösterir" },
          { cmd: "/show template", desc: "Modelin kullandığı sohbet şablonunu gösterir" },
        ],
      },
      {
        title: "Ayarla (/set)",
        items: [
          { cmd: "/set system", label: "/set system <metin>", desc: "Oturum için yeni bir sistem istemi tanımlar" },
          { cmd: "/set system clear", desc: "Tanımlanmış özel sistem istemini sıfırlar" },
          { cmd: "/set parameter", label: "/set parameter <k> <v>", desc: "Çalışma anında parametre değiştirir (ör. num_ctx 32768)" },
          { cmd: "/set format json", desc: "Modelin yalnızca geçerli JSON formatında yanıt üretmesini sağlar" },
          { cmd: "/set noformat", desc: "JSON format zorunluluğunu kaldırır" },
          { cmd: "/set think", desc: "Akıl yürütme destekli modellerde düşünme sürecini açar" },
          { cmd: "/set nothink", desc: "Akıl yürütme destekli modellerde düşünme sürecini kapatır" },
          { cmd: "/set history", desc: "Sohbet geçmişinin kaydedilmesini açar (/set nohistory kapatır)" },
          { cmd: "/set wordwrap", desc: "Uzun satırların kelime kaydırmasını açar (/set nowordwrap kapatır)" },
          { cmd: "/set verbose", desc: "Yanıt sonunda tok/s hız istatistiklerini gösterir (/set quiet gizler)" },
        ],
      },
    ],
  },
};

const TABS = ["antigravity", "claude", "codex", "opencode", "gemini", "ollama"];

function insertTextOf(it) {
  return it.noSpace ? it.cmd : `${it.cmd} `;
}

function detectKind(target) {
  const hay = [
    target?.app,
    target?.program?.key,
    target?.program?.name,
    ...(Array.isArray(target?.argv) ? target.argv : []),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  if (hay.includes("antigravity") || /\bagy\b/.test(hay)) return "antigravity";
  if (hay.includes("opencode") || hay.includes("evren")) return "opencode";
  if (hay.includes("claude")) return "claude";
  if (hay.includes("deepseek")) return "opencode";
  if (hay.includes("codex")) return "codex";
  if (hay.includes("gemini")) return "gemini";
  if (hay.includes("ollama")) return "ollama";
  return "antigravity";
}

function activeTarget() {
  const f = focused();
  const ags = agents();
  const ps = panes();
  const ts = terminals();

  let ag =
    (f?.agent ? ags.find((a) => a.address === f.agent) : null) ??
    (f?.terminal ? ags.find((a) => a.address === f.terminal) : null) ??
    (f?.pane ? ags.find((a) => a.pane === f.pane) : null) ??
    ags.find((a) => a.focused) ??
    null;

  if (ag) {
    const term = ts.find((t) => t.address === ag.address);
    return {
      address: ag.address,
      pane: ag.pane,
      app: ag.app,
      program: ag.program ?? term?.program ?? null,
      argv: term?.argv ?? null,
    };
  }

  const pane =
    (f?.pane ? ps.find((p) => p.pane === f.pane && p.terminal) : null) ??
    (f?.tab ? ps.find((p) => p.tab === f.tab && p.terminal) : null) ??
    null;

  if (pane?.terminal) {
    const term = ts.find((t) => t.address === pane.terminal);
    return {
      address: pane.terminal,
      pane: pane.pane,
      app: pane.app,
      program: pane.program ?? term?.program ?? null,
      argv: term?.argv ?? null,
    };
  }

  if (f?.terminal) {
    const term = ts.find((t) => t.address === f.terminal);
    return {
      address: f.terminal,
      pane: null,
      app: null,
      program: term?.program ?? null,
      argv: term?.argv ?? null,
    };
  }

  return null;
}

const FAV_KEY = "sero-slashcommands.favorites";

function loadFavorites() {
  try {
    const raw = localStorage.getItem(FAV_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function saveFavorites(map) {
  try {
    localStorage.setItem(FAV_KEY, JSON.stringify(map));
  } catch {}
}

export default class SeroSlashCommands extends View {
  init(_props, _cx) {
    this.manualKind = null;
    this.lastTargetAddr = null;
    this.favOnly = false;
    this.favorites = loadFavorites(); // { [kind]: string[] }
    this.query = "";
    this.lastAction = null; // { kind: "paste" | "copy", cmd: string, at: number }
    this.searchInput = InputState.new({ placeholder: "Komut veya açıklama ara…" });
    this.searchInput.on("change", (_e, cx) => {
      this.query = this.searchInput.value();
      cx.notify();
    });
  }

  favList(kind) {
    return Array.isArray(this.favorites[kind]) ? this.favorites[kind] : [];
  }

  isFav(kind, cmd) {
    return this.favList(kind).includes(cmd);
  }

  toggleFav(kind, cmd, cx) {
    const cur = this.favList(kind);
    const next = cur.includes(cmd) ? cur.filter((c) => c !== cmd) : [...cur, cmd];
    this.favorites = { ...this.favorites, [kind]: next };
    saveFavorites(this.favorites);
    cx.notify();
  }

  // Enter göndermeden odaklanan sohbete yapıştırır (kullanıcı devamını ekleyip kendisi gönderir)
  pasteIntoChat(it, target, cx) {
    if (!target?.address) {
      notify({ title: "Hedef terminal yok", body: "Önce bir ajan terminaline tıklayın.", level: "warning" });
      return;
    }
    const text = insertTextOf(it);
    cx.write_to_clipboard(text);
    if (target.pane) run("pane.focus", { pane: target.pane });
    else run("pane.focus", { terminal: target.address });
    run("terminal.paste");

    this.lastAction = { kind: "paste", cmd: it.cmd, at: Date.now() };
    cx.notify();
  }

  copyOnly(it, cx) {
    cx.write_to_clipboard(insertTextOf(it));
    this.lastAction = { kind: "copy", cmd: it.cmd, at: Date.now() };
    cx.notify();
  }

  interrupt(target) {
    if (!target?.address) return;
    if (target.pane) run("pane.focus", { pane: target.pane });
    else run("pane.focus", { terminal: target.address });
    hc(["interrupt", target.address]).catch((err) => {
      notify({ title: "Durdurulamadı", body: String(err?.message ?? err), level: "error" });
    });
  }

  render() {
    const t = theme();
    const target = activeTarget();
    const addr = target?.address ?? null;
    // Odaklanan ajan/terminal değiştiğinde aktif CLI'ye otomatik geç
    if (addr !== this.lastTargetAddr) {
      this.lastTargetAddr = addr;
      this.manualKind = null;
    }
    const detected = detectKind(target);
    const kind = this.manualKind ?? detected;
    const spec = CATALOG[kind] ?? CATALOG.antigravity;
    const q = this.query.trim().toLowerCase();
    const freshAction = this.lastAction && Date.now() - this.lastAction.at < 2200 ? this.lastAction : null;
    const favSet = new Set(this.favList(kind));

    const groups = spec.groups
      .map((g) => ({
        title: g.title,
        items: g.items.filter((it) => {
          if (this.favOnly && !favSet.has(it.cmd)) return false;
          if (!q) return true;
          return `${it.cmd} ${it.label ?? ""} ${it.desc}`.toLowerCase().includes(q);
        }),
      }))
      .filter((g) => g.items.length > 0);

    const totalCount = spec.groups.reduce((acc, g) => acc + g.items.length, 0);
    const favCount = spec.groups.reduce((acc, g) => acc + g.items.filter((it) => favSet.has(it.cmd)).length, 0);

    return v_flex()
      .size_full()
      .min_h(0)
      .bg(t.surface)
      .rounded(10)
      .border(1)
      .border_color(t.border)
      .overflow_hidden()
      .text_size(12.5)
      // Üst başlık
      .child(
        h_flex()
          .px(12)
          .h(38)
          .flex_none()
          .items_center()
          .justify_between()
          .border_b(1)
          .border_color(t.border)
          .bg(t.chrome)
          .child(
            h_flex()
              .gap(7)
              .items_center()
              .min_w(0)
              .child(svg("mods/sero-tabs/icons/terminal.svg").size(14).flex_none().text_color(t.accent))
              .child(div().font_semibold().text_size(12.5).text_color(t.foreground).truncate().child(`Komutlar (${totalCount})`)),
          )
          .child(
            h_flex()
              .gap(6)
              .items_center()
              .flex_none()
              .when(Boolean(target?.address), (el) =>
                el.child(
                  div()
                    .px(6)
                    .py(2)
                    .rounded(4)
                    .bg(t.raised)
                    .text_size(10.5)
                    .text_color(t.muted)
                    .child(`${target.program?.name || spec.short} · ${target.address}`),
                ),
              )
              .when(!target?.address, (el) =>
                el.child(div().text_size(10.5).text_color(t.dim).child("Ajan seçilmedi")),
              ),
          ),
      )
      // Ajan türü ve Favori seçici çipler
      .child(
        h_flex()
          .id("sc-tabs")
          .w_full()
          .px(8)
          .py(6)
          .gap(4)
          .flex_none()
          .flex_wrap()
          .items_center()
          .border_b(1)
          .border_color(t.border)
          .child(
            div()
              .id("sc-tab-fav")
              .px(7)
              .h(22)
              .flex_none()
              .flex()
              .items_center()
              .rounded(5)
              .text_size(11)
              .font_medium()
              .cursor_pointer()
              .bg(this.favOnly ? t.selected : t.chrome)
              .border(1)
              .border_color(this.favOnly ? (t.working ?? t.accent) : t.border)
              .text_color(this.favOnly ? (t.working ?? t.accent) : t.dim)
              .hover((s) => s.bg(t.hover).text_color(t.foreground))
              .tooltip(`${spec.label} favori komutları`)
              .on_click((_e, cx) => {
                this.favOnly = !this.favOnly;
                cx.notify();
              })
              .child(favCount > 0 ? `★ Favori (${favCount})` : "★ Favori"),
          )
          .children(
            (target?.address ? [kind] : TABS).map((id) => {
              const item = CATALOG[id];
              const on = !this.favOnly && (this.manualKind === id || (this.manualKind === null && detected === id));
              return div()
                .id(`sc-tab-${id}`)
                .px(7)
                .h(22)
                .flex_none()
                .flex()
                .items_center()
                .rounded(5)
                .text_size(11)
                .cursor_pointer()
                .bg(on ? t.selected : t.chrome)
                .text_color(on ? t.foreground : t.dim)
                .hover((s) => s.bg(t.hover).text_color(t.foreground))
                .on_click((_e, cx) => {
                  this.manualKind = target?.address ? null : id;
                  this.favOnly = false;
                  cx.notify();
                })
                .child(item.short);
            }),
          ),
      )
      // Hızlı arama kutusu
      .child(
        h_flex()
          .px(8)
          .py(6)
          .flex_none()
          .border_b(1)
          .border_color(t.border)
          .child(
            h_flex()
              .flex_1()
              .h(26)
              .px(8)
              .gap(6)
              .items_center()
              .rounded(6)
              .bg(t.canvas ?? t.background)
              .border(1)
              .border_color(t.input ?? t.border)
              .child(div().flex_1().min_w(0).child(Input.new(this.searchInput).h(20).w_full().text_size(11.5).text_color(t.foreground))),
          ),
      )
      // Komut listesi
      .child(
        v_flex()
          .id("sc-list")
          .w_full()
          .flex_1()
          .min_h(0)
          .p(8)
          .gap(10)
          .overflow_y_scrollbar()
          .mode("always")
          .when(groups.length === 0, (el) =>
            el.child(
              div()
                .px(8)
                .py(12)
                .text_size(12)
                .text_color(t.dim)
                .child(
                  this.favOnly
                    ? `${spec.label} için henüz favori komut yok. Satırlardaki ☆ yıldızına tıklayarak ekle.`
                    : "Eşleşen komut bulunamadı.",
                ),
            ),
          )
          .children(
            groups.map((g, gi) =>
              v_flex()
                .flex_none()
                .gap(3)
                .child(
                  div()
                    .px(6)
                    .pb(2)
                    .text_size(10.5)
                    .font_semibold()
                    .text_color(t.dim)
                    .child(`${g.title} (${g.items.length})`),
                )
                .children(
                  g.items.map((it, ii) => {
                    const pasted = freshAction?.kind === "paste" && freshAction.cmd === it.cmd;
                    const copied = freshAction?.kind === "copy" && freshAction.cmd === it.cmd;
                    const active = pasted || copied;
                    const fav = favSet.has(it.cmd);
                    return v_flex()
                      .id(`sc-${kind}-${gi}-${ii}`)
                      .px(8)
                      .py(6)
                      .gap(2)
                      .flex_none()
                      .rounded(7)
                      .cursor_pointer()
                      .bg(active ? t.selected : t.surface)
                      .border(1)
                      .border_color(active ? t.accent : t.border)
                      .hover((s) => s.bg(t.hover))
                      .on_click((_e, cx) => this.pasteIntoChat(it, target, cx))
                      .child(
                        h_flex()
                          .items_center()
                          .justify_between()
                          .gap(6)
                          .child(
                            div()
                              .flex_1()
                              .min_w(0)
                              .font_semibold()
                              .text_size(12)
                              .text_color(t.accent)
                              .truncate()
                              .child(it.label ?? it.cmd),
                          )
                          .child(
                            h_flex()
                              .gap(4)
                              .items_center()
                              .flex_none()
                              .when(pasted, (el) =>
                                el.child(div().text_size(10).text_color(t.done ?? t.accent).child("Eklendi")),
                              )
                              .child(
                                div()
                                  .id(`sc-fav-${kind}-${gi}-${ii}`)
                                  .px(5)
                                  .py(1)
                                  .rounded(4)
                                  .text_size(12.5)
                                  .text_color(fav ? (t.working ?? t.accent) : t.dim)
                                  .cursor_pointer()
                                  .hover((s) => s.bg(t.hover).text_color(t.working ?? t.accent))
                                  .tooltip(fav ? "Favorilerden çıkar" : "Favorilere ekle")
                                  .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
                                  .on_click((_e, cx) => {
                                    cx.stop_propagation();
                                    this.toggleFav(kind, it.cmd, cx);
                                  })
                                  .child(fav ? "★" : "☆"),
                              )
                              .child(
                                div()
                                  .id(`sc-cp-${kind}-${gi}-${ii}`)
                                  .px(6)
                                  .py(2)
                                  .rounded(4)
                                  .bg(copied ? t.accent : t.raised)
                                  .border(1)
                                  .border_color(copied ? t.accent : t.border)
                                  .text_size(10.5)
                                  .font_medium()
                                  .text_color(copied ? (t.accent_foreground ?? t.background) : t.muted)
                                  .cursor_pointer()
                                  .hover((s) => s.bg(t.hover).text_color(t.foreground))
                                  .tooltip("Komutu panoya kopyala")
                                  .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
                                  .on_click((_e, cx) => {
                                    cx.stop_propagation();
                                    this.copyOnly(it, cx);
                                  })
                                  .child(copied ? "Kopyalandı ✓" : "Kopyala"),
                              ),
                          ),
                      )
                      .child(
                        div()
                          .text_size(11.3)
                          .text_color(t.muted)
                          .child(it.desc),
                      );
                  }),
                ),
            ),
          ),
      )
      // Alt hızlı kontrol çubuğu
      .when(Boolean(target?.address), (el) =>
        el.child(
          h_flex()
            .px(8)
            .py(6)
            .gap(6)
            .flex_none()
            .items_center()
            .justify_between()
            .border_t(1)
            .border_color(t.border)
            .bg(t.chrome)
            .child(
              div()
                .text_size(10.8)
                .text_color(t.dim)
                .truncate()
                .child("Tıkla: sohbete ekle (Enter yok)"),
            )
            .child(
              div()
                .id("sc-interrupt")
                .px(8)
                .h(24)
                .flex_none()
                .flex()
                .items_center()
                .rounded(5)
                .bg(t.blocked + "22")
                .text_size(11)
                .font_semibold()
                .text_color(t.blocked)
                .cursor_pointer()
                .hover((s) => s.bg(t.blocked + "38"))
                .on_click(() => this.interrupt(target))
                .child("Ctrl+C Durdur"),
            ),
        ),
      );
  }
}
