# 11 · Yük arabasına eşlik eden görevli

[Canlı karşılaştırma](http://127.0.0.1:4181/studies/11-escort/) · [Düzenlenebilir Blender dosyası](../../characters/gauge/gauge.blend) · [Oyun modeli](gauge.glb) · [Küçük oyun örneği](game.mjs) · [Paket](../../exports/motion-stride-0.1.0.tgz)

**Problem:** Oyundaki araç programlanmış bir hızda ilerliyor. Yanındaki görevliye yürüyüş klibi verirseniz ayağı basarken yer kayabilir. Karakteri yavaşlatmak onu araçtan koparır. Kol ve bacak pozlarını elle düzenlemeden, oyun hızını değiştirmeden, elimizdeki kliple bu işi yapabilir miyiz?

## Önce ekrana bakın

1. **Devriye, 1,28 m/s, standart tempo.** Zemine ve tabana bakın. Aynı mankenin aynı klibi sabit tempoda **77,0 mm** kayıyor. Klip hızını ortalama yürüyüş hızına orantılarsanız **27,8 mm**, Motion ile **10,0 mm**. Kütüphanesiz özel çözücü de **10,0 mm**. Son iki görünümün benzemesi deneyin sonucu.
2. **1,70 m/s.** Devriye klibinde izin verilen tempoyu kullansanız bile bu sınırlar içinde çözüm yok. Oyunu yavaşlatmak yerine *Hızlı adım* klibini seçin. Araç aynı hızda kalır. Yeni klip yaklaşık 1,034× hızında çalışır.
3. **2,00 m/s.** Standart ayarda üç klip de reddedilir. Görülen başarısız hareket teşhis içindir. İzin verilen tempo aralığını ±%35'e genişletirseniz Hızlı adım kullanılabilir. Bu bir sanat yönetimi kararıdır, gizli bir geri dönüş değil.
4. Diğer başlangıçlar: Temkinli 0,68 m/s'de **82,7 → 10,0 mm**, Hızlı adım 1,85 m/s'de **75,0 → 10,0 mm**. Bu iki ok sabit 1× oynatıcıya göredir. Sistemin amacı önce 10 mm sınırına uymak, sonra kaydedilmiş tempoya en yakın kalmaktır; mümkün olan en küçük kayma için hareketi her koşulda hızlandırmak değildir.

![Dört yöntemde aynı basışın 350. milisaniyesi · sabit kamera ve gerçek konumlar](heel.jpg)

Burada **tek an** gösteriliyor: Devriye 1,28 m/s, standart tempo, `Heel_L` işaretinin başlangıçtan 0,350 saniye sonrasına kadar ileri yer değiştirmesi. Üstteki dört bölümlü döngü puanından farklı. Bu karede yalın oran yöntemi ve özel JS çözümü de Motion'dan daha az yer değiştirmiş. Fotoğraf için aynı Blender kamerasında sol ayak kesiti, Three.js oyuncusunun her yönteme verdiği kare ve kök konumuyla işlendi. Başlangıç ve son topuk koordinatları Blender ile Three arasında 0,001 mm'den az farklıydı.

![GAUGE · Aynı Blender modelinin iki yürüyüş karesi ve gerçek parmak deformasyonu](gauge.jpg)

## Bunu kendi oyunuma nasıl alırım?

**Oyuna alınan sürümde ek pay var.** Ekrandaki karşılaştırma ilk protokolü (sadece kayıtlı kareler) korur. Gerçek oynatma bu kareler arasında da poz üretiyor. İlk 121 kabulün yalnızca 15'i, 32 kat sık ölçümde de tam 10 mm altında kaldı; Motion tarafındaki en yüksek değer 10,061 mm. Yani başarısızlık sayısı çok, aşım fiziksel olarak çok küçük. Düzeltme, eşiği gevşetmek yerine planlama payını daraltır. [Ara kare deneyi](../../benchmarks/escort-subframes.mjs) her kemiğin gerçek eğrisiyle komşu örnekleri birleştiren doğrunun farkını, kilitlenebilecek bölümlerde 16 kat sık ölçer. En geniş fark aralığını yukarı yuvarlar; oyun hızı ve görsel kök ötelemesi zaten doğrusaldır. Devriye için 0,07 mm, Temkinli için 0,05 mm, Hızlı adım için 0,14 mm ayrıldı. İki bağımsız algoritma da bu payla **121/360** kabulü korudu; 32 kat sık örneklemede 121'inin tamamı geçti (Motion en çok 9,991 mm). Bu bir mühendislik düzeltmesi, sürekli zaman ispatı değil. Başka model, klip veya interpolasyonda payları yeniden ölçün.

GAUGE için [game.mjs](game.mjs), [clips.json](clips.json) ve [gauge.glb](gauge.glb) yeterli. Projede `three@0.187.0` ve `npm install ./motion-stride-0.1.0.tgz` ile [paket](../../exports/motion-stride-0.1.0.tgz) kurulu olmalı. Aşağıdaki kullanım bir ESM uygulamasındaki sahne ve oyun saatini kullanır; araştırma arayüzüne, yapay zekâya, dosya sunucusu dışında bir servise ya da iki karşılaştırma çözümüne bağımlı değil.

```js
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {escortGuard} from './game.mjs';

const asset = await new GLTFLoader().loadAsync('./gauge.glb');
const take = escortGuard(asset, 1.70, 'Patrol');
if (!take) throw new RangeError('Bu hızda kullanılabilir yürüyüş yok');
scene.add(take.actor.root);
// Oyun döngüsünde: başlangıçtan beri geçen saniye, dt değil.
take.actor.seek(elapsedSeconds);
```

Kök zaten `+Z` yönünde ilerler; hareketli kapsüle bağlayıp aynı ilerlemeyi ikinci kez eklemeyin. Yolun `v × t` kısmı oyun mantığına, periyodik küçük fark yalnızca görsele aittir. Bu örnek başlangıçta bir klip seçer. Her karede yeniden planlamaz, hareket halinde kesintisiz geçiş yapmaz. Başka bir iskelette taban işaretlerini, yönü, ölçeği ve basış aralıklarını yeniden tanımlayın; `game.mjs` içindeki kare numaraları evrensel değil. [Genel Three.js adaptörü](../../integrations/three/stride.md).

## Kontrollü karşılaştırma

Aynı yapılandırılmış modelin (GPT‑6.3 Astra High) iki bağımsız oturumuna [aynı görev](challenge.md) verildi. Biri yalnız JS ile [kendi çözücüsünü](plain.mjs) yazdı. Diğeri kurulu `motion-stride` ile [entegrasyon](motion.mjs) yazdı. İkisi de test modellerini görmeden teslim etti. Kodlarına elle düzeltme yapılmadı. **Bu iki üretim denemesidir; 360 ayrı model çağrısı değildir.** Üç klip × 40 oyun hızı × 3 tempo aralığı. Aynı GLB, aynı kemik örnekleri, aynı zemin ve aynı kurallar. [Protokol ve pilot sonrasındaki değişiklik](protocol.md) · [Bütün satırlar ve SHA-256 özetleri](results.json).

| Yöntem | Geçerli klip/hız/izin | Tüm denemelerde ortanca kayma | En az bir uygun klip bulunan hız/izin |
|---|---:|---:|---:|
| Sabit 1× | 0/360 | 148,0 mm | 0/120 |
| Ortalama hıza göre tempo | 0/360 | 78,5 mm | 0/120 |
| A · Bağımsız JS | 121/360 | 51,4 mm | 88/120 |
| B · Motion ile | 121/360 | 51,4 mm | 88/120 |

- İki çözüm aynı 121 durumda geçti, 239 durumda birlikte kaldı. İkisinin de tek başına kazandığı bir durum yok. Geçenlerde tempo değişimi ortancası %9,26. Kabul kararı aynı olsa da her karenin koordinatları veya geçiş tercihleri birebir aynı olmak zorunda değil.
- Üç klipten herhangi birini seçebilmek ayrı bir sorudur. ±%2 tempoda **9/40**, ±%20'de **39/40**, ±%35'te **40/40** hız karşılanıyor. Klip değişimine izin verilmiyorsa standart ayarda geçen sayı **46/120**. “%100 başarı” demek yanlış olur.
- Gönderilen kodlar 220 ve 104 fiziksel satır; yorumlar ve boş satırlar hariç 193 ve 91. B mevcut 16.828 baytlık sıkıştırılmış paketi kullanıyor; çözücü mantığı yok olmadı. Birer uygulama üstünden geliştirme süresi ya da geliştirici tercihi ölçülemez.
- Bir yerel Node 26.13.1 arm64 koşusunda, 12 ısınma girdisinden sonra her girdide A/B sırası değiştirilerek, **tek seferlik planlama** ortancası A'da 1,94 ms, B'de 0,59 ms; p95 sırasıyla 9,87 ve 2,45 ms. Bunlar bu iki modül için ölçümlerdir; tarayıcı FPS'i, yükleme, kanıt denetimi ve çizim dahil değil. `--time` ile yeniden ölçün. Bağımsız A'nın bu paketten daha hızlı başka bir uygulaması olabilir.
- GAUGE adımlarının doğal ileri ivmesi yerinde klibe aktarırken çıkarıldı. Bu kurguda tek bir tempo oranının yetersiz kalması beklenebilir; her oyun klibinde olacağı iddia edilmiyor. Ayrı [Quaternius CC0](https://quaternius.com/packs/universalanimationlibrary) `Walk_Loop` kontrolünde aynı ajanlar **38/120** ve **38/120**, sabit oynatıcı **3/120**, oran ayarı **0/120**. Buradaki ayak bileği ve ön ayak kemikleri taban yüzeyi değil, yaklaşık işaretler. Bu satırları ana sonuçlarla toplamayın. [Dış klip kayıtları](quaternius.json).

## Neyi ölçüyoruz?

Her basışta önce topuk sonra ön ayak; geçiş karesinde ikisi birlikte. Dört temas bölümünün her birinde aynı noktanın dünya koordinatında ileri yöndeki en büyük ve en küçük konumu arasındaki farkı ölçüp **en kötüsünü** gösteriyoruz. Bu toplam yol değil. 10 mm tam aralık, en iyi sabit hedefin iki yanında 5'er mm demek. Aynı girdiyle iki denetleyiciye de bir sabit tempo ve en fazla 30 mm ileri/geri gövde payı veriliyor. Bu pay saniyede en fazla 0,40 m değişebilir; döngü başı ve sonu sıfırdır. Eklem pozları aynı fazda değişmez. [Denklemler](protocol.md) · [ispatın bağımsız denetimi](../../workflows/audit-roll.mjs).

İlk geniş pencerede, havaya kalkan topuğu ölçmek hâlâ mümkündü. Taban yüksekliğini bütün basış boyunca ±1 mm ile sınırladık; ilk ölçümü de `originalWindow` altında sakladık. İki yöntem için de 122 yerine 121 geçiş kaldı. Fark: Temkinli 0,8231 m/s, ±%2. Zemine uygun çözümün 10,07 mm kayması eşiği küçük bir farkla aşıyor.

**Bu bir hareketli yükü itme simülasyonu değil.** Görevli yanında yürüyor; tutuş kuvveti, ağırlık aktarımı ve çarpışma çözülmüyor. El klibi yalnızca eklem denetimi. Dönüş, hız geçişi, eğimli zemin, farklı vücut yapısı, kuvvet dengesi, ara karelerde kesintisiz kilit ve algısal kalite bu puanın dışında. Fizik, farklı beden ve temas deneyleri [önceki seride](../../README.md). [Önceki teknolojiler ve özgünlük sınırı](../../research/escort-prior.md).

## Modeli düzenleme ve tekrar üretme

GAUGE özgün bir test mankenidir. 1,85 m boyunda; gövde, saha yeleği, askılar, şort ve iki bot; 65 kemik, iki elde 30 parmak segmenti ve 8 eksenel dönüş kemiği. `Root → Pelvis → Spine` üzerinden FK, iki parçalı bacak IK'si, topuktan menteşeli buruna yuvarlanma, omuz/kalça karşı dönüşü, parmak eklemlerinde ayrı dönüşler. Parmaklar bir nesneye otomatik uyum sağlamıyor. Blender'da **Dope Sheet → Action Editor** ile `Patrol`, `Caution`, `March`, `Grip` seçin. Kemikleri görmek için **Viewport Overlays** seçeneğini açın; gerekirse Armature → Viewport Display → In Front. [Özgün geometri ve iskelet](../../characters/gauge/build.py) · [hareket üreticisi](../../characters/gauge/animate.py). Projenin [MIT lisansı](../../LICENSE) özgün model ve hareketlerine de uygulanır. Harici oyun modeli veya hareket paketi dağıtılmıyor.

Hazır varlıklarla depo kökünde:

```sh
npm ci
npm start                         # http://127.0.0.1:4181/studies/11-escort/
# İkinci terminalde:
node --test tests/escort.test.mjs
npm run bench:escort               # kayıtlı sonuçla karşılaştırır
npm run bench:escort -- --time
npm run bench:escort -- --cost     # sayı hesabı, sahne hazırlığı ve oynatma ayrı
node benchmarks/escort-subframes.mjs
# İsteğe bağlı: integrations/three/stride.md içindeki SHA-256 sabitli CC0 dosya
STRIDE_WALK_GLB=/path/to/UAL1_Standard.glb npm run bench:escort -- --external
```

Komut dosyalarıyla **yeniden üretmek**, düzenlenmiş `.blend`, `.glb` ve ölçümlerin üzerine yazar; kendi düzenlemenizi önce farklı adla kaydedin. Blender 5.2.1, 60 Hz. `rig.blend` animasyonsuz ara dosyadır. GLB tekrar dışarı aktarılırsa içerik özeti değişebilir; denetimi yeni varlıkla yeniden üretin.

```sh
blender -b --factory-startup --disable-autoexec --python-exit-code 1 --python characters/gauge/build.py
blender -b --factory-startup --disable-autoexec characters/gauge/rig.blend --python-exit-code 1 --python characters/gauge/animate.py
npm run bench:escort -- --write
node --test tests/escort.test.mjs
```

Testler gerçek dışa aktarılmış deride on parmağın açılıp kapanmasını, yürüyüşlerde her bot köşesini, tekrar sınırını geçen temasları, yanlış başarı bildirimini, doğrudan paket ile aynı oyundaki seçim ve retleri denetler. [Merkezdeki yürütücü ve puanlama](engine.mjs) · [ölçüm döngüsü](../../benchmarks/escort.mjs) · [testler](../../tests/escort.test.mjs).