# Motion

## [12 — Motion Ground · interactive contact repair](http://127.0.0.1:4181/studies/12-ground/)

**Motion Ground · RC8** · [Play the same-input comparison](http://127.0.0.1:4181/studies/12-ground/play.html) · [Install](ground/GETTING_STARTED.md) · [First test and follow-ups](research/ground-blind/README.md) · [Attribution](ground/THIRD_PARTY.md) · [Static site ZIP](exports/motion-ground-site.zip).

**One clip, two synchronized characters.** Run `npm ci --ignore-scripts && npm start` for the [Three.js scene](http://127.0.0.1:4181/studies/12-ground/native.html), or open a native project: [Blender](demos/blender/README.md) · [Unity](demos/unity/README.md) · [Unreal](demos/unreal/README.md). Each comparison uses identical inputs on both sides. The hosts use different example characters, not a single cross-engine benchmark.

On the same eight external characters, 1/14 clips passed on the frozen first attempt, 5/14 after the first revision and **14/14 after adapting to these rigs**. Worst-foot horizontal slide averaged 84.68 mm untreated and 1.24 mm repaired. This is a regression result on known clips, not a universal success rate. [All rows](research/ground-blind/rc8.json) · [Whole-step motion, including regressions](research/ground-blind/flow-rc8.json).

[Open the moving-character comparison](http://127.0.0.1:4181/studies/12-ground/try.html?example=astronaut). Compare pinning a sliding boot with preserving intentional movement through a change in game speed. [Same-asset measurements, failed cases and pivot ambiguity](research/ground-force/README.md).

Start with `npm ci --ignore-scripts && npm start`. [Repair a local animated GLB](http://127.0.0.1:4181/studies/12-ground/try.html) or compare the **same** skinned take before and after on 161 movements. **Automatic** estimates contacts without taking the animator's labels; **Labelled** uses them. Inspect the boots on Caution, then compare IK only against Motion Ground on Patrol at **+12%** travel. Export both actions in one editable GLB.

[Get the kit](exports/motion-ground.zip) · [Rust / Three.js / Blender / Unity / Unreal](ground/README.md) · [Evidence and failure cases](ground/RESULTS.md). Earlier studies below are historical controls with different objectives and edit permissions.

**Bir hareket farklı bedenlerde ne kadar değişmeli?** Motion, hareketin hangi koşullarda geçerli olduğunu, nerede bozulduğunu ve hangi düzeltmenin işe yaradığını ölçer. İlk dokuz deney sentetik. Onuncu deney, sentetik yürüyüşe ek olarak gerçek hareket verilerini ve bir oyun animasyonunu inceliyor.
 
## [11 — Oyundaki yük arabasına ayak uydur](http://127.0.0.1:4181/studies/11-escort/)

`npm ci && npm start` ile aç. Aynı manken ve aynı yürüyüşle başla. Hızı **1,70 m/s** yap: Devriye klibinin neden reddedildiğine ve oyun hızını değiştirmeden hangi yürüyüşün seçildiğine bak. [Oyuna ekle](studies/11-escort/game.mjs) · [Blender dosyası](characters/gauge/gauge.blend) · [Ölçümler ve sınırlar](studies/11-escort/README.md) · [En yakın çözümler](research/escort-prior.md).

Aynı modelle bağımsız yazılan iki çözüm aynı 121/360 durumda başarılı oldu. **Kütüphane, iyi bir özel çözüme göre daha az kayma sağlamadı.** Kazanç, hazır çözüm, doğrulanabilir ret kararı ve daha az uygulama kodu. Varsayılan tempo sınırında üç klipten en az biri 40 oyun hızının 39'unu karşıladı. Bu, tek klibin her hıza uyduğu anlamına gelmiyor.

## [10 — Yürüyüşü oyunun hızına uyarla](http://127.0.0.1:4181/studies/10-stride/)
 
Yerinde yürüyen bir klibin ve temas aralıklarının varsa, eklem açılarını değiştirmeden hangi hızlarda çalıştığını hesapla. Gerekirse `map.pace({playback:[.8,1.25]}).player(1.30)` ile 1,30 m/s için 1×'e en yakın geçerli oynatma katsayısını seç. `fitRollingClip` topuktan ön ayağa hangi karede geçileceğini iki ayak için birlikte seçer. Çözüm yoksa oynatıcı döndürmez. Sınır, işaretli karelerde **ileri yöndeki nokta hatası** için; tam 3B temas veya fizik garantisi değil.
 
[Paketi indir](exports/motion-stride-0.1.0.tgz) · [Kendi projenle kullan](runtime/README.md) · [Three.js](integrations/three/stride.md) · [Matematik ve karşı örnekler](studies/10-stride/README.md) · [Gerçek veri sonuçları](BENCHMARKS.md#stride-and-pivot-transfer). `npm run pack:stride` paketi yerelde üretir, kayıt servisine göndermez. `npm run bench:stride` bağımsız tekrar grubunu ölçer. [Veri lisansı: CC BY 4.0](research/stride-data/README.md#data-credit-and-changes); veri pakette yok.

**Topuk geçişi ve tempo birlikte:** `fitRollingClip` seçeneklerine `playback: [0.95, 1.05]` ekle. Oyun hızı sabit kalır. [105 yürüyüş döngüsünde](research/stride-roll/tempo-results.md) 5 mm sınırını geçenlerin sayısı 81’den 100’e çıktı. Kalan beşinde, iki ayağın eşzamanlı ölçümleri çelişiyor. Tek başına tempo veya gövdeyi ileri geri almak bunu düzeltemez. Daha basit yöntemler de aynı başarı sayısını verdi. `node research/stride-roll/tempo.mjs` tüm grupları ve rakipleri karşılaştırır.

## Deneyleri aç

Node.js 22+ ve npm; yerel sunucu için Python 3. Depo kökünde:

```sh
npm ci --ignore-scripts
npm start
```

**[Deney kataloğu](http://127.0.0.1:4181/) · [03 — Otomatik hareket onarımı](http://127.0.0.1:4181/studies/03-repair/) · [04 — İtme sonrası toparlanma](http://127.0.0.1:4181/studies/04-recovery/)**

**[08 — Sabit ayakla hareket takibi](http://127.0.0.1:4181/studies/08-tracking/)** · Önceki 521 simülasyonun tamamı artık aynı eşikleri geçiyor. Bunlara +120 N ileri darbede başarısız olan altı koşul da dahil. Daha önce reddedilen 307 isteğin 239’u simüle edildi, 149’u geçti. Tüm isteklerde sonuç **515/828 → 670/828**. Kalan 68 ret ile 90 fizik hatasını ayrı sayıyoruz. [Yöntem](studies/08-tracking/README.md) · [Karşılaştırma](BENCHMARKS.md#tracking-after-inverse-refusal) · `npm run bench:tracking`.

**[09 — Fiziksel adımla toparlanma](http://127.0.0.1:4181/studies/09-landing/)** · 12 cm tabanla +120 N itme uygula. Sabit ayaklı karakter kayarken adım atan karakter 17 cm ileride yere basıyor. Dengeyi bozan 102 koşulun tamamında toparlandı; 81’inde gerçekten adım attı. 24 koşulda denge bozulmadı. Bu deney durağan başlıyor; 08’in ayak hedeflerini değiştirerek puan kazanmıyor. [Yöntem](studies/09-landing/README.md) · [Ölçümler](BENCHMARKS.md#articulated-step-recovery) · `npm run bench:landing`.

**[06 — Ray ivmesini sınırla](http://127.0.0.1:4181/studies/06-guard/?example=steady)** · Eski ve yeni denetleyiciyi aynı darbeyle karşılaştır. +30 N örneğinde ayak kayması 107,3 mm’den 5,2 mm’ye iniyor. İlk ihlale git, grafikte tek fizik adımlık tepeleri incele. [Geç darbe](http://127.0.0.1:4181/studies/06-guard/?example=timing) örneğinin süresini **Program** penceresinden değiştir. **Sonucu indir** ile her fizik adımındaki ivmeyi de kaydedebilirsin.

**Sonuç:** Simüle edilebilen 521 koşulun 515’inde takip ve motor sınırları birlikte korundu. 307 istek simülasyona giremedi; bunlar dahil edildiğinde 515/828. Altı başarısız koşulun hepsi 0,1 saniyelik +120 N ileri darbeydi. Ayak hedefleri değiştirilmedi. [Yöntem](studies/06-guard/README.md) · [Ölçümler ve ret nedenleri](BENCHMARKS.md#measured-rail-control) · `npm run bench:guard`.

**[07 — Tek adımla toparlanma](http://127.0.0.1:4181/studies/07-step/)** · 04’ün basitleştirilmiş denge modelinde +36 N·s itkiyi uygula. Konma anına git, ardından savurma süresini 0,60 saniyeye çıkar. Yeterli mesafeye basabilmek ile zamanında basabilmek farklı koşullar. Bu, 06’daki eklemli karakterin adım attığı anlamına gelmiyor. [Yöntem](studies/07-step/README.md) · [Sonuçlar](BENCHMARKS.md#one-step-recovery) · `npm run bench:step`.

**[05 — İleri fizik laboratuvarını aç](http://127.0.0.1:4181/studies/05-forward/)** · Planlanan hareketi MuJoCo'da motorlarla takip et. Ayaklar zemine sabitlenmiyor. Aynı başlangıç, yük ve eklem sınırlarıyla üç kontrol yöntemini karşılaştır. Beklenmedik itmeye önce −30 N, sonra +30 N ver; ayak kaymasını, kalça sapmasını ve temas yükünün ne kadar süre yetersiz kaldığını izle. `npm run bench:forward` ana ölçümleri, `npm run bench:forward -- --challenge` ayrı sınamayı çalıştırır. [Yöntem](studies/05-forward/README.md) · [Sonuçlar](BENCHMARKS.md#forward-tracking).

**05 sonucu:** Kayar gövde, 165 isteğin 100'ünde ileri simülasyona girebildi ve bu 100 hareketin tümünde takip eşiklerini korudu. Ayrı sınamada 54 hareketin 52'sini tamamladı. 60 Hz'de görünmeyen kısa ray ivmeleri var; bu sonuç motorun her fizik adımında 5 m/s² altında kaldığını göstermiyor. [Başarısız örnekler ve ham veriler](BENCHMARKS.md#disturbance-and-transfer).

**Hareketin tamamını sına:** [İvmeli hareket](http://127.0.0.1:4181/studies/03-repair/?solver=motion) aynı iskelette yalnızca kalça yüksekliğini değiştirir. [Kayar gövde](http://127.0.0.1:4181/studies/03-repair/?solver=carriage) ise ayrı bir sentetik anatomi kullanır. Varsayılan uzun gövdede sırayla 70, 92 ve 119 kare ivmeli sınamayı geçiyor; iki uç kare sınanamıyor. **Hata** düğmeleriyle başarısız kareleri gez. Oklar duruş kuvvetlerini gösterir; hareket sonucu alttaki *İvmeli* satırındadır.

[`npm run bench:motion`](benchmarks/motion.mjs) üç yöntemi [aynı 165 istekte](benchmarks/motion.csv) karşılaştırır. Sabit gövdede eksiksiz hareket sayısı 5'ten 19'a çıktı. Raylı gövde 114 isteği karşılıyor; kalan 51 istekte neden daha ileri gidilemediğini [ölçümler](BENCHMARKS.md#moving-repair) açıklıyor. Bu, ileri fizik simülasyonu değil. [Sabit gövde programı](motion-programs/moving.json) · [Raylı program](motion-programs/carriage.json).

Önce [ters itme örneğini](http://127.0.0.1:4181/studies/03-repair/#program=%7B%22push%22%3A-65%2C%22strength%22%3A1%7D&frame=0) aç ve **Yan yana** seç. Uzun karakterde 34 poz tutulamıyor. Karaktere özel geometrik çözümde 18, yük altında onarımda sıfır poz kalıyor. Kalçanın en büyük düzeltmesi 1,62 cm; ayaklar ve süre aynı. Düzenleme payını sıfırla, sonra yeniden artır. **İvmelerle uygun** sayacına da bak: hareket sırasında 119 karenin yalnızca 71'i geçiyor. 04, bu karakterden ayrı bir denge deneyi.

- [Onarım yöntemi](studies/03-repair/README.md) · [Toparlanma modeli](studies/04-recovery/README.md) · [Ölçümler](BENCHMARKS.md).
- [Düzenlenebilir yük programı](motion-programs/carry.json) · [Ajan iş akışı](workflows/README.md) · [Blender, Three.js ve Unreal aktarımı](integrations/README.md).
- `npm run bench:repair` ve `npm run bench:recovery` ölçümleri yeniden çalıştırır. `npm run verify -- motion-programs/limit.json yeni-inceleme` düzenlenebilir program, konumlar, kontroller ve tarayıcı bağlantısını yeni bir klasöre yazar. `npm run export -- yeni-kayit.json` varsayılan deneyin çözülmüş örneklerini çıkarır.

### Hazır çıktılar

| Örnek | Düzenle | Oynat | Denetle |
|---|---|---|---|
| Uzun · 65 N | [Blender](exports/blender/motion.blend) | [GLB](exports/blender/motion.glb) | [Program](exports/limit/program.json) · [Unreal](exports/unreal.json) |
| Orta · çakışan yükler | [Blender](exports/carry/blender/motion.blend) | [GLB](exports/carry/blender/motion.glb) | [Program](exports/carry/program.json) · [Unreal](exports/carry/unreal.json) |
| Sürtünme yetersiz | [İstek](exports/slip/request.json) | Hareket üretilmedi | [Ret gerekçesi](exports/slip/review.json) |

03'te **Program → Dosya aç** ile programı veya izi seç. Tarayıcı programı yeniden çözer. Blender dosyaları düzenlenebilir; GLB yalnızca örneklenmiş hareketi taşır. [Unreal projesinde](integrations/unreal/MotionTransfer.uproject) `MotionTrace` ve `MotionTrace1` birer işaretçi sekansıdır; iskelet denetleyicisi değildir. [Ölçümler ve bilinen çarpışma hatası](BENCHMARKS.md#host-readback--pose-fidelity-is-not-contact-validity).

## Temel deneyler

[Deney 02 · Yük altında duruş](http://127.0.0.1:4181/studies/02-load/) — Ayağı tam hedefte olan karakter o pozu tutabilir mi? İki ayağa kuvveti dağıtırken taban boyunu, sürtünmeyi, bilek açısını ve altı eklemin tork sınırını birlikte sınar. Her kareyi ayrı bir sabit duruş olarak değerlendirir; oynatma, dinamik simülasyon değildir.

- [Sınır örneğini aç](http://127.0.0.1:4181/studies/02-load/?example=limit). Uzun karakterde tork çarpanı 0,80 iken 60. kareyi incele. **Ortak eğri** yerine **Bağımsız** seç. Her ikisi de ayak hedeflerini tutturuyor; yalnızca biri o kareyi verilen torkla taşıyabiliyor.
- 75 kg ve 65 N'da sürtünmeyi 0,06'ya indir. İki ayağın toplam yatay kuvvet sınırı yaklaşık 44 N olur. Eklem kapasitesini artırmak bu açığı kapatamaz.
- 56 cm / 24 cm'de ortak ve bağımsız yöntemleri karşılaştır. Ortak yolun üretilememesi, her karakterin kendi başına başarısız olduğu anlamına gelmez.

`npm run bench:load` eşleştirilmiş deneyi, `node benchmarks/load.mjs --csv` sayısal tabloyu üretir. [Denklemler, örnek kod ve deney koşulları](studies/02-load/README.md) · [Sonuçlar](BENCHMARKS.md#study-02--frozen-frame-statics).

[Deney 01 · İki sabit temas arasında ağırlık aktarımı](http://127.0.0.1:4181/studies/01-sharing/). Bağımlılık kurulduktan sonra deneyler internet, model, API anahtarı veya karakter dosyası gerektirmez. Sunucuyu `Ctrl+C` ile durdurabilirsin.

1. Önce kısa karakterin arka ayağını, ardından uzun karakterin ön dizini izle. Aynı karede başlangıç hareketiyle uyarlanmış hareketi karşılaştır. Ayak hedefi ile gerçekleşen nokta arasındaki farkı büyütmek için mesafeyi artır.
2. Aralığı 32 cm, basamak yüksekliğini 0 yap. Tek ortak eğri mümkün mü? Sonra 56 cm / 12 cm değerlerine dön. Ortak eğriyi değiştirme hakkıyla her karaktere ayrı düzeltme hakkı farklı şeyler.
3. Aralığı 85 cm, yüksekliği 36 cm yap. Tek bir iskelet için çelişen sınırları diğer karakterleri değiştirerek çözemezsin. Burada doğru çıktı başarısızlığı göstermek.

`npm test` beş deneyin matematiksel, geometrik ve fiziksel kontrollerini, `npm run bench` ilk deneyin koşullarını ve yerel sürelerini çalıştırır. `node benchmarks/sharing.mjs --csv` ilk tabloyu üretir. [Yöntem ve ispat](EXPERIMENTS.md) · [Sonuçlar](BENCHMARKS.md) · [Sınırlar](LIMITATIONS.md).

## Araştırma rehberi

- [Ana bulgular ve ajanla hareket düzenleme deneyi](RESEARCH.md) · [önceki çalışmalar, kod, lisans ve ölçümler](PRIOR_ART.md) · [altı araştırma yönünün puanlaması](NOVELTY.md).
- [Tarayıcı, Blender ve Unreal için karar ölçütleri](ARCHITECTURE.md) · [bilimsel ölçüm protokolü](research/evaluation.md) · [fal model ve API incelemesi](research/fal.md).
- [Kararlar](DECISIONS.md) · [koşullu araştırma planı](ROADMAP.md) · [durum](PROGRESS.md). Teknik dosyalar uluslararası katkı için İngilizce; deney arayüzü ve bu giriş Türkçe.

## Kaynağı değiştir

[Hareket programı ve sentetik iskeletler](studies/01-sharing/study.mjs) ile [sınır çözücüsü](studies/01-sharing/solver.mjs) görüntüleyiciden bağımsız. Hareketi tanımlayan `phase` fonksiyonunu veya gövde ölçülerini değiştirip hem tarayıcıyı hem ölçümleri yeniden çalıştır. `solve` ile yeni bir iskelet yazmadan en küçük örneği deneyebilirsin:

```sh
node --input-type=module <<'JS'
import {solve} from './studies/01-sharing/solver.mjs';
const bands = [[.70,.76],[.80,.87]].map(([lo,hi]) => ({low:[lo],high:[hi],speed:0}));
console.log(solve(bands, 0, .90));
JS
```

Bu iki aralık arasında 0,04 boşluk var. Ortak değer 0,78 seçilirse iki taraf da en fazla 0,02 düzeltmeyle kendi sınırında kalır. Bu sonuç, bir karakterin fiziksel olarak dengede kalabildiğini göstermez.

[MIT](LICENSE) yalnızca deponun özgün çalışmalarını kapsar. Bağlantı verilen yayınlar, veri kümeleri, modeller ve kütüphaneler kendi koşullarına tabidir.
