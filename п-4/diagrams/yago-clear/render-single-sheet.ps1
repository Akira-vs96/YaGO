param([string]$SourcePath)
$ErrorActionPreference='Stop'
$defs=[IO.File]::ReadAllText((Join-Path $PSScriptRoot 'render.ps1'))
$defs=$defs.Substring(0,$defs.IndexOf('# Each row'))
$defs=$defs.Replace('$PSScriptRoot',("'"+$PSScriptRoot.Replace("'","''")+"'"))
$defs=$defs.Replace('StartSheet 1600 $height','StartSheet 1800 $height').Replace('pageWidth="1600"','pageWidth="1800"')
. ([scriptblock]::Create($defs))
$script:out=$PSScriptRoot
if(-not $SourcePath){$SourcePath=Join-Path $PSScriptRoot '../../../docs/week-03/p2/idef0-yago.drawio'}
$source=[IO.File]::ReadAllText($SourcePath)
$script:geometry=@{}
function N([string]$id,[int]$x,[int]$y,[int]$w,[int]$h,[string[]]$lines,[string]$kind='external'){
    Node $id $x $y $w $h $lines $kind
    $script:geometry[$id]=@($x,$y,$w,$h)
}
function E([string]$id,[string]$s,[string]$t,[int]$x1,[int]$y1,[int]$x2,[int]$y2,[string]$label){
    Segment $x1 $y1 $x2 $y2 '#087F8C'
    if($y1 -eq $y2){
        $d=if($x2 -gt $x1){-10}else{10}
        Segment $x2 $y2 ($x2+$d) ($y2-5) '#087F8C'
        Segment $x2 $y2 ($x2+$d) ($y2+5) '#087F8C'
        Txt (($x1+$x2)/2) ($y1-12) $label 18
        $offset='<mxPoint x="0" y="-15" as="offset"/>'
        $style='verticalAlign=bottom;'
    }else{
        $d=if($y2 -gt $y1){-10}else{10}
        Segment $x2 $y2 ($x2-5) ($y2+$d) '#087F8C'
        Segment $x2 $y2 ($x2+5) ($y2+$d) '#087F8C'
        Txt ($x1+22) (($y1+$y2)/2+6) $label 19 '#23364D' 'start'
        $offset='<mxPoint x="22" y="0" as="offset"/>'
        $style='align=left;verticalAlign=middle;'
    }
    $a=$script:geometry[$s];$b=$script:geometry[$t]
    $culture=[Globalization.CultureInfo]::InvariantCulture
    $sx=(($x1-$a[0])/$a[2]).ToString($culture);$sy=(($y1-$a[1])/$a[3]).ToString($culture)
    $tx=(($x2-$b[0])/$b[2]).ToString($culture);$ty=(($y2-$b[1])/$b[3]).ToString($culture)
    $script:cells.Add(('<mxCell id="{0}" parent="1" edge="1" source="{1}" target="{2}" value="{3}" style="edgeStyle=none;html=0;endArrow=block;strokeColor=#087F8C;strokeWidth=2;fontSize=18;fontFamily=Arial;labelBackgroundColor=#ffffff;{9}exitX={4};exitY={5};entryX={6};entryY={7};exitPerimeter=0;entryPerimeter=0;"><mxGeometry relative="1" as="geometry">{8}</mxGeometry></mxCell>' -f $id,$s,$t,(Esc $label),$sx,$sy,$tx,$ty,$offset,$style))
}
BeginPage 'DFD деңгейі 1' 2200
Label 'title' 50 30 1700 'DFD · YaGo: клиент сұранымынан қызмет нәтижесіне дейін' 32
Label 'subtitle' 50 85 1700 'Такси · жеткізу · самокат / велосипед жалдау | 1-деңгей · жобалық модель' 22
Label 'left-head' 50 160 500 'ҚАТЫСУШЫЛАР МЕН СЫРТҚЫ ЖҮЙЕЛЕР' 18
Label 'middle-head' 720 160 500 'ДЕРЕКТЕРДІ ӨҢДЕУ ПРОЦЕСТЕРІ' 18
Label 'right-head' 1420 160 350 'ДЕРЕКТЕР ҚОЙМАЛАРЫ' 18
N 'p1' 720 240 360 180 @('1.0','Пайдаланушыны тексеру') 'process'
N 'p2' 720 540 360 180 @('2.0','Сұранымды тексеру','және қабылдау') 'process'
N 'p3' 720 840 360 180 @('3.0','Бағыт пен','ресурсты таңдау') 'process'
N 'p4' 720 1140 360 200 @('4.0','Қызметті орындау,','мәртебені жаңарту') 'process'
N 'p5' 720 1460 360 180 @('5.0','Нәтижені сақтау','және қызметті аяқтау') 'process'
N 'p6' 720 1800 360 170 @('6.0','Тарифтер мен паркті','басқару') 'process'
N 'client-login' 50 285 300 90 @('E1 · Клиент','Жүйеге кіру')
N 'client-request' 50 585 300 90 @('E1 · Клиент','Қызметке сұраным')
N 'client-result' 50 1505 300 90 @('E1 · Клиент','Қызмет нәтижесі')
N 'osrm' 50 850 300 150 @('E4 · OSRM','Маршрут сервисі')
N 'lock' 50 1135 300 90 @('E5 · Құлып эмуляторы','Самокат / велосипед')
N 'operator' 50 1265 300 90 @('E2 · Орындаушы','Жүргізуші / курьер / оператор')
N 'admin' 50 1840 300 90 @('E3 · Әкімші','Тарифтер мен парк')
N 'd1' 1420 260 330 140 @('D1','Пайдаланушылар,','сессиялар') 'store'
N 'd2-routing' 1420 815 330 85 @('D2','Тарифтер, техника, геозоналар') 'store'
N 'd3-booking' 1420 955 330 85 @('D3','Тапсырыстар мен жалдаулар') 'store'
N 'd3-progress' 1420 1200 330 85 @('D3','Тапсырыстар мен жалдаулар') 'store'
N 'd3-finish' 1420 1435 330 85 @('D3','Тапсырыстар мен жалдаулар') 'store'
N 'd4' 1420 1590 330 85 @('D4','Оқиғалар мен қызмет тарихы') 'store'
N 'd2-admin' 1420 1840 330 85 @('D2','Тарифтер, техника, геозоналар') 'store'
E 'e01' 'client-login' 'p1' 350 330 720 330 'Тіркелу / кіру деректері'
E 'e02' 'd1' 'p1' 1420 285 1080 285 'Сессия және рөлдер'
E 'e03' 'p1' 'd1' 1080 375 1420 375 'Пайдаланушы / сессия жазбасы'
E 'e04' 'p1' 'p2' 900 420 900 540 'Тексерілген сессия'
E 'e05' 'client-request' 'p2' 350 630 720 630 'Қызмет, мекенжай, себет / QR'
E 'e06' 'p2' 'p3' 900 720 900 840 'Тексерілген тапсырыс'
E 'e07' 'p3' 'osrm' 720 880 350 880 'Маршрут сұранымы'
E 'e08' 'osrm' 'p3' 350 970 720 970 'Бағыт, қашықтық, уақыт'
E 'e09' 'd2-routing' 'p3' 1420 865 1080 865 'Тариф, қолжетімді ресурс'
E 'e10' 'p3' 'd3-booking' 1080 990 1420 990 'Бронь / жалдау жазбасы'
E 'e11' 'p3' 'p4' 900 1020 900 1140 'Тағайындалған қызмет'
E 'e12' 'p4' 'lock' 720 1155 350 1155 'Құлыпты ашу / жабу командасы'
E 'e13' 'lock' 'p4' 350 1210 720 1210 'Құлып жауабы, телеметрия'
E 'e14' 'p4' 'operator' 720 1280 350 1280 'Орындау тапсырмасы'
E 'e15' 'operator' 'p4' 350 1330 720 1330 'Мәртебе және координаттар'
E 'e16' 'p4' 'd3-progress' 1080 1245 1420 1245 'Мәртебе және орын деректері'
E 'e17' 'p4' 'p5' 900 1340 900 1460 'Аяқталған қызмет, құн'
E 'e18' 'd3-finish' 'p5' 1420 1480 1080 1480 'Тапсырыс мәртебесі'
E 'e19' 'p5' 'd4' 1080 1620 1420 1620 'Қорытынды жазба'
E 'e20' 'p5' 'client-result' 720 1550 350 1550 'Қызмет нәтижесі, есептелген құн'
Segment 50 1740 1750 1740 '#CBD5E1'
Label 'admin-caption' 50 1750 1500 'ӘКІМШІЛІК БАСҚАРУ · D2 қоймасындағы деректерді жаңартады' 19
E 'e21' 'admin' 'p6' 350 1885 720 1885 'Тариф / парк өзгерістері'
E 'e22' 'p6' 'd2-admin' 1080 1885 1420 1885 'Жаңартылған тарифтер / техника'
Label 'legend1' 50 2025 1700 'Тікбұрыш — қатысушы; дөңгелектелген блок — процесс; ашық блок — қойма; жебе — деректер ағыны.' 19
Label 'legend2' 50 2065 1700 'Бірдей E немесе D нөмірі — сол бір объект. Қайталанған блоктар сызықтардың қиылысуын азайтады.' 19
Label 'legend3' 50 2105 1700 'OSRM — маршрут қажет қызметтерге; құлып — жалдауға. Телеметрия: координаттар, заряд, құлып күйі.' 19
Label 'legend4' 50 2145 1700 'Стрелкалар уақыт ретін емес, деректерді көрсетеді. Есептелген құн төлем расталғанын білдірмейді.' 19
Finish 'dfd-single-sheet'
$pattern='(?s)<diagram\b(?=[^>]*\bid="dfd-level-1")[^>]*>.*?</diagram>'
if([regex]::Matches($source,$pattern).Count -ne 1){throw 'Expected exactly one DFD tab'}
$replacement=$script:pages[0].Replace('id="dfd-single-sheet"','id="dfd-level-1"')
$fixed=[regex]::Replace($source,$pattern,[Text.RegularExpressions.MatchEvaluator]{param($m) $replacement})
[IO.File]::WriteAllText((Join-Path $PSScriptRoot 'idef0-yago-dfd-fixed.drawio'),$fixed,[Text.UTF8Encoding]::new($false))
