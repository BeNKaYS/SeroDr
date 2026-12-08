// Modun teşhisleri Türkçe; dış programların ham ayrıntıları gerektiğinde korunur.
export function errorText(error) {
  const text = String(error?.message ?? error ?? "İşlem başarısız").replace(/^Error: /, "");
  if (/Permission denied/i.test(text)) return "SSH erişimi reddedildi. Anahtarlı giriş ayarını kontrol et.";
  if (/Host key verification failed/i.test(text)) return "SSH sunucu kimliği doğrulanamadı. Makineye terminalden bağlanıp kimliğini kontrol et.";
  if (/Connection refused|actively refused|ECONNREFUSED/i.test(text)) return "Tarayıcı yayınına bağlantı reddedildi. Oturum kapanmış veya yayın kapalı olabilir.";
  if (/Could not request local forwarding|cannot listen to port|Address already in use/i.test(text)) return "SSH tüneli açılamadı: yerel bağlantı noktası kullanımda olabilir.";
  if (/timed? out|ETIMEDOUT/i.test(text)) return "Bağlantı zaman aşımına uğradı.";
  if (/Could not resolve hostname|Name or service not known/i.test(text)) return "SSH makine adresi çözülemedi.";
  if (/^(?:disconnected|closed|connection closed)$/i.test(text)) return "Bağlantı kapandı.";
  return text;
}
