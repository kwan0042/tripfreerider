const DATES=[['6月26日','6/26','六'],['6月27日','6/27','日'],['6月28日','6/28','一'],['6月29日','6/29','二'],['6月30日','6/30','三'],['7月1日','7/1','四'],['7月2日','7/2','五'],['7月3日','7/3','六'],['7月4日','7/4','日']];
const REG=[['cap','首都・雷克雅內斯'],['gc','黃金圈'],['s','南岸'],['se','東南・冰川湖'],['e','東部'],['n','北部・米湖'],['nw','西北'],['w','西部・斯奈山半島']];
/* places: n name, is local name, ll map point, nv routing point (meeting place / car park), g graph node, sg gravel spur,
   d default stay (min), x note, tg tags, o not in the Google list, h can be a night's stay, hotel booked hotel name, why stay reason, r region */
const P={
kef:{n:'凱夫拉維克機場',is:'Keflavík Airport (KEF)',ll:[63.985,-22.6056],g:'kef',r:'cap',air:1},
thingh:{n:'Thingholt by Center Hotels',sn:'Thingholt',is:'Þingholtsstræti 5, 101 Reykjavík',ll:[64.1465,-21.935],g:'rvk',r:'cap',h:1,d:30,hotel:'Thingholt by Center Hotels',why:'你哋訂咗嘅酒店，喺 101 區，行去教堂同海旁都近',x:'市中心街泊要收費，入住前問酒店附近邊個停車場最方便。'},
hallg:{n:'哈爾格林姆教堂',is:'Hallgrímskirkja',ll:[64.1417,-21.9266],g:'rvk',r:'cap',d:120,x:'搭𨋢上鐘樓睇彩色屋頂全景（收費）。之後行 Skólavörðustígur 彩虹路同 Laugavegur 買手信、食嘢。'},
harpa:{n:'市中心散步・舊港',is:'Laugavegur · Harpa · Old Harbour',ll:[64.1503,-21.9327],g:'rvk',r:'cap',d:180,x:'舊港、Harpa 音樂廳、Sun Voyager 維京船雕塑，再轉入 Laugavegur 買手信。早啲食晚飯、早啲瞓。'},
sky:{n:'天空溫泉',is:'Sky Lagoon（Kópavogur）',ll:[64.116,-21.944],g:'kop',r:'cap',d:150,tg:['預約'],x:'無邊際海景溫泉，做埋 7 步儀式（Ritual）。離市中心約 15 分鐘車。'},
blue:{n:'藍湖',is:'Blue Lagoon',ll:[63.8804,-22.4495],g:'bl43s',r:'cap',d:150,tg:['預約'],x:'有行李寄存。浸之前頭髮塗護髮素，礦物質會令頭髮好乾。近年間中因火山活動臨時關閉，出發前睇官網。'},
thing:{n:'辛格韋德利國家公園',is:'Þingvellir',ll:[64.2559,-21.1299],g:'thing',r:'gc',d:90,o:1,x:'北美同歐亞板塊之間嘅裂谷。由 Hakið 遊客中心行 Almannagjá 步道落去，再行去 Öxarárfoss 瀑布。停車收費。'},
bruar:{n:'布魯瀑布',is:'Brúarfoss',ll:[64.2645,-20.5155],g:'bruar',r:'gc',d:90,x:'冰藍色河水沖入裂縫。由 37 號公路旁嘅停車場沿河邊步道行入去，出發前睇 Google 地圖最新評論。'},
geysir:{n:'間歇泉',is:'Geysir · Strokkur',ll:[64.3104,-20.3024],g:'geysir',r:'gc',d:75,x:'Strokkur 大約每 5–10 分鐘噴一次，企喺上風位。對面 Geysir Center 有餐廳，可以喺度食午餐。'},
gull:{n:'黃金瀑布',is:'Gullfoss',ll:[64.3271,-20.1199],g:'gull',r:'gc',d:45,o:1,x:'兩級落差嘅大瀑布，上下兩個觀景台都值得行。由 Geysir 開過去約 10 分鐘。'},
kerid:{n:'凱瑞斯火山口',is:'Kerið',ll:[64.0413,-20.885],g:'kerid',r:'gc',d:30,o:1,x:'紅色火山口入面有個藍綠色湖，沿邊行一圈約 30 分鐘。入場收費。'},
hella:{n:'Hella',is:'Hella',ll:[63.835,-20.4],g:'hella',r:'s',h:1,o:1,d:30,why:'清單冇酒店；1 號公路上，去黃金圈同南岸都順路',x:'有超市同油站。'},
shor:{n:'Seljalandsfoss Horizons',sn:'Horizons',is:'Seljalandsfoss Horizons',ll:[63.604,-19.955],g:'shor',r:'s',h:1,d:30,hotel:'Seljalandsfoss Horizons',why:'你哋訂咗嘅酒店，喺 Eystra-Seljaland，離瀑布約 2 km',x:'附近補給選擇少，Hvolsvöllur 超市約 20 分鐘車。'},
hvols:{n:'Hvolsvöllur',is:'Hvolsvöllur',ll:[63.7524,-20.2246],g:'hvols',r:'s',h:1,o:1,d:30,why:'清單冇酒店；離 Seljalandsfoss 約 20 分鐘',x:'有超市同油站，可以補給。'},
selj:{n:'塞里雅蘭瀑布',is:'Seljalandsfoss',ll:[63.6156,-19.9886],g:'selj1',r:'s',d:75,tg:['收費'],x:'可以行到水簾後面，會成身濕，著防水外套。向北行 5 分鐘有藏喺石縫入面嘅 Gljúfrabúi。停車要付費。'},
skoga:{n:'斯科加瀑布',is:'Skógafoss',ll:[63.5321,-19.5114],g:'skogar',r:'s',d:60,x:'60 米高水簾，晴天有彩虹。右邊樓梯約 500 級上到頂。'},
solh:{n:'索爾黑馬冰川',is:'Sólheimajökull',ll:[63.5306,-19.3696],g:'solh',r:'s',d:60,o:1,x:'由 221 號路入去停車場，行 15–20 分鐘見到冰舌。冇嚮導唔好行上冰川。'},
dyrh:{n:'迪霍拉嶼',is:'Dyrhólaey',ll:[63.4027,-19.1286],g:'dyrh',r:'s',d:45,o:1,x:'海蝕拱門同燈塔，夏天有海鸚。上燈塔段路斜，5–6 月雀鳥繁殖期有時限時開放。'},
reyn:{n:'雷尼斯黑沙灘',is:'Reynisfjara',ll:[63.4044,-19.0447],g:'reynj',r:'s',d:75,x:'玄武岩柱同海蝕柱。瘋狗浪會突然湧上岸，千祈唔好背向大海或者行近水邊。'},
katla:{n:'Katla 冰洞',is:'Katla Ice Cave（Vík 集合）',ll:[63.54,-18.83],nv:[63.4186,-19.006],g:'vik',r:'s',d:210,tg:['預約'],x:'喺 Vík 集合，坐超級吉普車去 Kötlujökull 冰川邊嘅冰洞，全程約 3 小時，冰爪同頭盔由團提供。要早訂，揀定出發時間。'},
vik:{n:'維克',is:'Vík í Mýrdal',ll:[63.4186,-19.006],g:'vik',r:'s',h:1,d:45,why:'清單冇酒店；南岸房少，要早訂',x:'紅屋頂教堂可以影維克全景同海蝕柱。有超市同油站。'},
yoda:{n:'尤達洞',is:'Gígjagjá (Yoda Cave)',ll:[63.417,-18.7645],g:'hjor',sg:1,r:'s',d:30,x:'Hjörleifshöfði 山腳嘅岩洞，由洞內望出去似 Yoda。最後一段係碎石路。'},
fjadr:{n:'羽毛峽谷',is:'Fjaðrárgljúfur',ll:[63.7713,-18.1717],g:'fjadrj',r:'s',d:60,x:'約 100 米深嘅蜿蜒峽谷，沿東邊步道上觀景台，來回約 1 小時。'},
klaus:{n:'Kirkjubæjarklaustur',is:'Kirkjubæjarklaustur',ll:[63.789,-18.05],g:'klaus',r:'s',h:1,o:1,d:30,why:'清單冇酒店；Vík 同 Skaftafell 中間',x:'入油、超市補給。'},
skaft:{n:'斯卡夫塔山冰川徒步',is:'Icelandic Mountain Guides · Skaftafell',ll:[64.0157,-16.966],g:'skaftj',r:'se',d:240,tg:['預約'],x:'喺遊客中心集合，團約 3–4 小時，冰爪、冰斧、安全帶由團提供。著防水行山鞋。'},
svarti:{n:'黑瀑布',is:'Svartifoss',ll:[64.0275,-16.9753],nv:[64.0157,-16.966],g:'skaftj',r:'se',d:100,o:1,x:'由 Skaftafell 遊客中心行上去，來回約 1.5 小時。瀑布後面係黑色玄武岩柱。'},
freys:{n:'Skaftafell 一帶',is:'Freysnes',ll:[63.992,-16.9],g:'freys',r:'se',h:1,o:1,d:30,why:'清單冇酒店；房少，要早訂',x:'Freysnes 有油站同小超市。'},
mula:{n:'穆拉峽谷',is:'Múlagljúfur Canyon',ll:[63.9887,-16.3972],nv:[63.993,-16.436],g:'mulaj',sg:1,r:'se',d:120,x:'冇路牌嘅隱世峽谷，由 1 號公路轉入碎石路去停車場。去主觀景點來回約 3.9 km，冇廁所同設施。'},
fjalls:{n:'冰河湖',is:'Fjallsárlón',ll:[64.0161,-16.372],g:'fjallsj',r:'se',d:40,x:'比 Jökulsárlón 細但人少，冰川直接落湖，近距離睇浮冰。'},
jokul:{n:'傑古沙龍冰河湖',is:'Jökulsárlón',ll:[64.0784,-16.2306],nv:[64.0485,-16.1795],g:'jokul',r:'se',d:90,tg:['可預約'],x:'浮冰喺湖面慢慢漂出大海，出海口成日有海豹。可以坐水陸兩用船或者快艇（要預約）。'},
diamond:{n:'鑽石沙灘',is:'Diamond Beach',ll:[64.0446,-16.1777],g:'jokul',r:'se',d:40,x:'衝上黑沙灘嘅碎冰晶瑩通透，喺冰河湖對面馬路。'},
hjok:{n:'Hótel Jökulsárlón',is:'Hótel Jökulsárlón（Suðursveit）',ll:[64.108,-16.03],g:'hjok',r:'se',h:1,d:30,hotel:'Hótel Jökulsárlón – Glacier Lagoon Hotel',why:'清單入面嘅酒店，喺冰河湖以東約 13 km（位置約略）',x:'第二朝開 15 分鐘返到冰河湖，可以趁旅行團未到。'},
hofn:{n:'赫本',is:'Höfn',ll:[64.2539,-15.2082],g:'hofnj',r:'se',h:1,o:1,d:60,why:'清單冇酒店；東南部最大嘅鎮',x:'漁港小鎮，午餐試招牌龍蝦（langoustine）。入油、超市補給。'},
vestra:{n:'維斯塔洪恩山',is:'Vestrahorn · Stokksnes',ll:[64.2526,-14.9963],g:'almann',sg:1,r:'se',d:60,o:1,x:'黑沙丘倒影對住尖山。經私人路入去，要喺 Viking Café 買門票。'},
djupi:{n:'都皮沃古爾',is:'Djúpivogur',ll:[64.6566,-14.2836],g:'djupj',r:'e',o:1,d:40,x:'小漁港，海邊有一排石雕蛋「Eggin í Gleðivík」。上 Öxi 山路前入油。'},
n1001:{n:'Hotel 1001 Nótt',is:'Hotel 1001 Nótt（Egilsstaðir 近郊）',ll:[65.222,-14.445],g:'egil',r:'e',h:1,d:30,hotel:'Hotel 1001 Nótt',why:'清單入面嘅酒店，喺 Lagarfljót 湖邊、離 Egilsstaðir 約 5 km',x:'Egilsstaðir 市中心有超市同餐廳，開車約 10 分鐘。'},
egil:{n:'埃伊爾斯塔濟',is:'Egilsstaðir',ll:[65.2653,-14.3948],g:'egil',r:'e',h:1,o:1,d:30,why:'清單冇酒店；東部交通中心',x:'東部最大嘅鎮，超市、油站、餐廳都喺度。去米湖約 165 km 冇乜補給，入滿油。'},
seydis:{n:'塞濟斯菲厄澤',is:'Seyðisfjörður',ll:[65.2596,-14.0094],g:'seydis',r:'e',d:75,x:'翻過 Fjarðarheiði 山口落到峽灣小鎮，彩虹路盡頭係藍色教堂。'},
studl:{n:'玄武岩峽谷',is:'Stuðlagil Canyon',ll:[65.164,-15.31],g:'skjold',r:'e',d:150,x:'藍綠色河水穿過六角形玄武岩柱。西岸（Grund）有觀景台，約 45 分鐘；東岸可以落到谷底，來回約 5 km，要 2–2.5 小時。附近冇餐廳。'},
dettif:{n:'黛提瀑布',is:'Dettifoss',ll:[65.8147,-16.3846],g:'dettif',r:'n',d:75,o:1,x:'歐洲水量最大嘅瀑布之一。由 1 號公路轉 862 號柏油路去西岸停車場，再行 15 分鐘。'},
hverir:{n:'地熱區',is:'Hverir（Námafjall）',ll:[65.6413,-16.8092],g:'nama',r:'n',d:45,x:'泥漿池同噴氣孔，硫磺味好重。只可以行指定範圍，地面好熱。'},
baths:{n:'米湖溫泉',is:'Mývatn Nature Baths',ll:[65.6307,-16.8481],g:'jardb',r:'n',d:120,tg:['預約'],x:'藍色地熱溫泉，比藍湖細，晚上人少，邊浸邊睇午夜太陽。'},
grjot:{n:'洞穴溫泉',is:'Grjótagjá',ll:[65.6262,-16.8828],g:'vogarm',r:'n',d:20,x:'熔岩洞入面嘅地熱水，水溫太高唔可以落水，只可以睇。'},
myv:{n:'米湖',is:'Reykjahlíð, Mývatn',ll:[65.6447,-16.911],g:'reykj',r:'n',h:1,d:30,why:'清單冇酒店；北岸 Reykjahlíð 選擇最多，南岸 Skútustaðir 都得',x:'夏天湖邊多蠓蟲，可以帶防蟲網。'},
myvat:{n:'米湖一帶',is:'Mývatn（Hverir · Grjótagjá · Dimmuborgir）',ll:[65.62,-16.88],g:'vogarm',r:'n',d:150,x:'地熱區 Hverir、洞穴溫泉 Grjótagjá、熔岩迷宮 Dimmuborgir 都喺湖東邊，相距 10 分鐘車內。想逐個排，可以喺「加景點」揀返個別景點。'},
dimmu:{n:'黑色城堡熔岩迷宮',is:'Dimmuborgir',ll:[65.5917,-16.9122],g:'dimmu',r:'n',d:60,x:'奇形怪狀嘅熔岩柱同洞穴，有幾條環形步道，揀 1 小時嗰條剛好。'},
skutu:{n:'偽火山口',is:'Skútustaðagígar',ll:[65.5677,-17.0377],g:'skutu',r:'n',d:30,o:1,x:'米湖南岸一個個綠色小火山口，環形步道約 30 分鐘。'},
husav:{n:'胡薩維克觀鯨',is:'Húsavík',ll:[66.0449,-17.3389],g:'husav',r:'n',d:210,o:1,tg:['預約'],x:'北部觀鯨小鎮，船團約 3 小時，6–7 月見到座頭鯨機會高。'},
goda:{n:'眾神瀑布',is:'Goðafoss',ll:[65.6828,-17.5502],g:'goda',r:'n',d:40,o:1,x:'就喺 1 號公路旁邊嘅馬蹄形瀑布，兩邊岸都有觀景位。'},
akur:{n:'阿克雷里',is:'Akureyri',ll:[65.6797,-18.0909],g:'akur',r:'n',h:1,o:1,d:90,why:'清單冇酒店；北部最大城市',x:'北部首府，食飯、行步行街同 Akureyrarkirkja 教堂樓梯，入油。'},
hvits:{n:'犀牛石',is:'Hvítserkur',ll:[65.6066,-20.6359],g:'hvits',r:'nw',d:45,tg:['碎石路'],x:'海上 15 米高嘅玄武岩，似一隻低頭飲水嘅犀牛。行 716／711 號碎石路入去，觀景台落沙灘約 10 分鐘。'},
laug:{n:'Hótel Laugarbakki',is:'Hótel Laugarbakki（Miðfjörður）',ll:[65.3486,-20.8843],g:'laug',r:'nw',h:1,d:30,hotel:'Hótel Laugarbakki',why:'清單入面嘅酒店，喺 Hvammstangi 附近',x:'附近 Hvammstangi 有超市同油站。'},
kirkju:{n:'草帽山',is:'Kirkjufell · Kirkjufellsfoss',ll:[64.9268,-23.311],g:'kirkj',r:'w',d:60,x:'冰島最多人影嘅山，由小瀑布後面取景。附近 Grundarfjörður 可以食飯。'},
grund:{n:'格倫達菲厄澤',is:'Grundarfjörður',ll:[64.924,-23.255],g:'grund',r:'w',h:1,o:1,d:30,why:'清單冇酒店；草帽山就喺鎮邊',x:'有超市、油站同餐廳。'},
ytri:{n:'海豹灘',is:'Ytri Tunga',ll:[64.8037,-23.0814],g:'ytrij',r:'w',d:45,x:'金色沙灘，礁石上成日有海豹曬太陽，6–7 月機會最大。保持距離。'},
budir:{n:'黑教堂',is:'Búðakirkja',ll:[64.8215,-23.3843],g:'budir',r:'w',d:20,o:1,x:'熔岩原上一間黑色木教堂，影相 15–20 分鐘就夠。'},
arnar:{n:'阿爾納斯塔皮',is:'Arnarstapi',ll:[64.7667,-23.6239],g:'arnar',r:'w',d:60,o:1,x:'玄武岩海崖同石拱門，沿海岸步道可以行去 Hellnar（單程約 2.5 km）。'},
djupal:{n:'黑卵石灘',is:'Djúpalónssandur',ll:[64.7527,-23.8964],g:'djupal',r:'w',d:45,o:1,x:'黑色鵝卵石海灘同沉船殘骸，喺 Snæfellsjökull 國家公園入面。'},
borgn:{n:'博爾加內斯',is:'Borgarnes',ll:[64.5383,-21.9206],g:'borg',r:'w',h:1,o:1,d:30,why:'清單冇酒店；去斯奈山半島同返首都都方便',x:'有超市、油站同餐廳。'},
deild:{n:'地熱溫泉',is:'Deildartunguhver',ll:[64.6631,-21.4106],g:'deild',r:'w',d:20,o:1,x:'歐洲流量最大嘅溫泉，就喺 50 號路邊。'},
hraun:{n:'熔岩瀑布',is:'Hraunfossar · Barnafoss',ll:[64.7027,-20.9778],g:'hraun',r:'w',d:40,o:1,x:'泉水由熔岩層之間滲出，形成幾百米長嘅瀑布群。'},
husaf:{n:'Húsafell',is:'Húsafell',ll:[64.699,-20.87],g:'husaf',r:'w',h:1,o:1,d:30,why:'清單冇酒店；朗格冰川團喺呢度集合',x:'附近有溫泉同餐廳。'},
lang:{n:'朗格冰川',is:'Langjökull Glacier West',ll:[64.63,-20.53],nv:[64.699,-20.87],g:'husaf',r:'w',d:240,tg:['預約'],x:'喺 Húsafell 集合坐冰川車上冰，參加冰隧道或者雪地電單車團。冰上好凍，著齊手套、帽同防水外套。'}
};
/* road graph: nodes [lat,lng]; roads [class, 'n1 n2 n3:km'] (":km" fixes that edge's length) */
const N={
kef:[63.985,-22.605],k41:[63.975,-22.555],bl43:[63.968,-22.395],bl43s:[63.893,-22.43],vogar:[63.982,-22.33],straum:[64.04,-22.05],hfj:[64.066,-21.96],kop:[64.105,-21.9],rvk:[64.14,-21.905],artun:[64.122,-21.815],raud:[64.1,-21.76],sandsk:[64.075,-21.66],litla:[64.05,-21.52],hellish:[64.03,-21.38],hverag:[64.002,-21.19],selfoss:[63.935,-21.0],mos:[64.168,-21.7],
r36a:[64.19,-21.5],r36b:[64.225,-21.3],thing:[64.256,-21.125],r36c:[64.24,-21.0],r365:[64.225,-20.86],laugv:[64.214,-20.73],r37a:[64.24,-20.6],bruar:[64.258,-20.53],geysir:[64.311,-20.302],gull:[64.325,-20.125],r35a:[64.172,-20.45],r35b:[64.1,-20.63],kerid:[64.041,-20.885],fludir:[64.135,-20.31],r30m:[64.0,-20.43],r30s:[63.905,-20.62],
hella:[63.835,-20.4],hvols:[63.752,-20.225],selj1:[63.611,-20.005],shor:[63.604,-19.955],s1a:[63.565,-19.8],s1b:[63.547,-19.62],skogar:[63.528,-19.505],solh:[63.495,-19.33],dyrh:[63.452,-19.2],reynj:[63.432,-19.09],vik:[63.419,-19.005],hjor:[63.43,-18.77],myrd1:[63.47,-18.55],myrd2:[63.56,-18.36],eldh:[63.68,-18.22],fjadrj:[63.752,-18.13],klaus:[63.789,-18.05],s1c:[63.84,-17.85],s1d:[63.93,-17.6],s1e:[63.97,-17.3],skaftj:[64.002,-16.955],freys:[63.99,-16.9],hof:[63.9,-16.69],kvisk:[63.965,-16.46],mulaj:[63.9887,-16.3972],fjallsj:[64.012,-16.37],jokul:[64.046,-16.18],breid:[64.085,-16.08],hjok:[64.108,-16.03],smyrl:[64.16,-15.75],s1f:[64.22,-15.5],hofnj:[64.29,-15.25],almann:[64.33,-15.05],lon:[64.4,-14.85],hvaln:[64.405,-14.55],s1g:[64.5,-14.45],djupj:[64.65,-14.32],beru1:[64.71,-14.43],oxi0:[64.765,-14.52],oxi1:[64.82,-14.62],skrid:[64.93,-14.68],skrid2:[65.1,-14.55],egil:[65.265,-14.395],
beru2:[64.78,-14.25],breidv:[64.79,-14.01],stodv:[64.835,-13.87],faskr:[64.93,-14.02],reyd:[65.035,-14.215],fagri:[65.17,-14.33],fjardh:[65.275,-14.17],seydis:[65.26,-14.01],
fella:[65.285,-14.43],e1a:[65.36,-14.56],e1b:[65.42,-14.75],jok1:[65.36,-14.93],skjold:[65.285,-15.08],h1a:[65.33,-15.4],h1b:[65.4,-15.7],modr:[65.43,-15.9],h1c:[65.55,-16.05],grims:[65.64,-16.12],detj:[65.645,-16.4],det1:[65.73,-16.4],dettif:[65.813,-16.395],nama:[65.64,-16.78],jardb:[65.633,-16.85],reykj:[65.644,-16.905],
vogarm:[65.62,-16.92],dimmu:[65.592,-16.912],hofdi:[65.578,-16.96],skutu:[65.567,-17.038],myw:[65.585,-17.16],myn:[65.635,-17.05],r87a:[65.75,-17.2],r87b:[65.9,-17.3],husav:[66.045,-17.34],
n1a:[65.64,-17.35],n1b:[65.675,-17.47],goda:[65.683,-17.55],n1c:[65.7,-17.75],vadla:[65.705,-17.92],akur:[65.682,-18.09],
w1a:[65.735,-18.19],oxnd:[65.6,-18.48],oxnh:[65.48,-18.78],w1b:[65.5,-19.1],varma:[65.553,-19.45],vatnsk:[65.52,-19.75],w1c:[65.54,-20.0],blond:[65.66,-20.28],w1d:[65.58,-20.43],vidi:[65.43,-20.62],laug:[65.352,-20.87],hvamm:[65.396,-20.944],w1e:[65.25,-21.0],bru:[65.165,-21.105],holt:[65.0,-21.05],w1f:[64.845,-21.43],bifr:[64.765,-21.555],w1g:[64.66,-21.7],r50j:[64.6,-21.83],borg:[64.54,-21.92],w1h:[64.47,-21.95],hvalg:[64.39,-21.77],hvals:[64.32,-21.84],kjal:[64.22,-21.86],
r716:[65.55,-20.6],hvits:[65.6,-20.63],deild:[64.663,-21.41],reykh:[64.665,-21.29],hraun:[64.703,-20.978],husaf:[64.699,-20.87],
s54a:[64.62,-22.1],s54b:[64.72,-22.45],vegam:[64.845,-22.84],s54c:[64.82,-22.98],ytrij:[64.812,-23.08],budir:[64.822,-23.38],arnar:[64.768,-23.62],s574a:[64.74,-23.8],djupal:[64.753,-23.9],s574b:[64.85,-23.98],hellis:[64.915,-23.88],olafs:[64.894,-23.71],s54d:[64.93,-23.5],kirkj:[64.93,-23.305],grund:[64.924,-23.255],s54e:[64.97,-23.0],n56:[64.975,-22.85],styk:[65.0,-22.73],s56:[64.91,-22.83],s54f:[65.03,-22.4],s54g:[65.07,-22.05],budard:[65.11,-21.77],r59:[65.12,-21.45],r60a:[64.98,-21.62]
};
const ROADS=[
['A','kef k41 bl43 vogar straum hfj kop rvk'],['B','bl43 bl43s'],['C','rvk artun'],
['A','artun raud sandsk litla hellish hverag selfoss r30s hella hvols selj1 shor s1a s1b skogar solh dyrh reynj vik hjor myrd1 myrd2 eldh fjadrj klaus s1c s1d s1e skaftj freys hof kvisk mulaj fjallsj jokul breid hjok smyrl:16 s1f:18 hofnj:22 almann lon hvaln s1g:25 djupj:28 beru1 oxi0'],
['G','oxi0 oxi1:10 skrid:9'],['A','skrid skrid2 egil'],
['A','oxi0 beru2 breidv stodv faskr reyd'],['B','reyd fagri egil'],['B','egil fjardh:12 seydis:15'],
['A','egil fella e1a e1b jok1 skjold h1a h1b modr h1c grims detj nama jardb reykj myn:7 myw:9 n1a:13 n1b:12 goda:10 n1c:12 vadla:12 akur:12'],
['B','detj det1 dettif'],['B','reykj vogarm dimmu hofdi skutu myw'],['B','myn r87a:13 r87b:16 husav:16'],
['A','akur w1a oxnd oxnh w1b varma vatnsk w1c blond w1d vidi laug w1e bru holt w1f bifr w1g r50j borg w1h hvalg hvals kjal mos artun'],
['B','laug hvamm'],['G','vidi r716:18 hvits:10'],
['B','mos r36a r36b thing r36c:8 r365:10 laugv:10 r37a:9 bruar:6 geysir:15 gull'],['B','geysir r35a r35b kerid selfoss'],['B','r35a fludir r30m r30s'],
['B','r50j deild reykh hraun husaf'],
['B','borg s54a s54b vegam s54c ytrij budir arnar s574a djupal s574b hellis olafs s54d kirkj grund s54e n56 styk'],['B','n56 s56 vegam'],
['B','styk s54f:28 s54g:25 budard:22 r59:22 bru:22'],['B','budard r60a w1f']
];
const SPD={A:78,B:66,G:40,C:40},FAC={A:1.15,B:1.15,G:1.2,C:1.25};
const hav=(a,b)=>{const t=Math.PI/180,dA=(b[0]-a[0])*t,dO=(b[1]-a[1])*t,x=Math.sin(dA/2)**2+Math.cos(a[0]*t)*Math.cos(b[0]*t)*Math.sin(dO/2)**2;return 12742*Math.asin(Math.sqrt(x))};
const ADJ={};
ROADS.forEach(([c,s])=>{let prev=null;s.split(' ').forEach(tok=>{const [id,k]=tok.split(':');if(!N[id])throw new Error('node '+id);if(prev){const km=k?+k:hav(N[prev],N[id])*FAC[c],min=km/SPD[c]*60;(ADJ[prev]=ADJ[prev]||[]).push([id,km,min]);(ADJ[id]=ADJ[id]||[]).push([prev,km,min])}prev=id})});
function path(a,b){
 const dist={[a]:0},km={[a]:0},from={},seen=new Set();
 for(;;){let u=null,best=Infinity;for(const k in dist)if(!seen.has(k)&&dist[k]<best){best=dist[k];u=k}
  if(u===null)return null;if(u===b)break;seen.add(u);
  for(const [v,k,m] of ADJ[u]||[]){const nd=dist[u]+m;if(dist[v]===undefined||nd<dist[v]){dist[v]=nd;km[v]=km[u]+k;from[v]=u}}}
 const ids=[b];while(ids[0]!==a)ids.unshift(from[ids[0]]);
 return {km:km[b],min:dist[b],ids};
}
const loc=p=>P[p].nv||P[p].ll;
const RC={};
function route(a,b){
 const key=a+'>'+b;if(RC[key])return RC[key];
 let r;
 if(a===b)r={km:0,min:0,pts:[],walk:0};
 else{
  const A=P[a],B=P[b],la=loc(a),lb=loc(b),d=hav(la,lb);
  if(d<2)r={km:d*1.3,min:Math.max(5,d*1.3/4.5*60),pts:[la,lb],walk:1};
  else if(A.g===B.g)r={km:d*1.3,min:d*1.3/40*60,pts:[la,lb],walk:0};
  else{
   const sp=p=>{const k=hav(N[P[p].g],loc(p))*1.25;return k<.3?[0,0]:[k,k/(P[p].sg?32:42)*60]};
   const pa=sp(a),pb=sp(b),q=path(A.g,B.g);
   r={km:pa[0]+q.km+pb[0],min:pa[1]+q.min+pb[1],pts:[la,...q.ids.map(i=>N[i]),lb],walk:0};
  }
 }
 r.km=Math.round(r.km);r.min=Math.round(r.min/5)*5;
 return RC[key]=r;
}
/* the order the user sent (their file "Iceland Ring Road, Jun 26 – Jul 4"): [title, start, stay, stops ('id', 'id:dur', 'id@HH:MM'), memo] */
const TPL={U:{n:'你哋目前嘅次序',days:[
 ['抵達・藍湖・首都','10:00','thingh',['blue','hallg','harpa'],'08:45 落機，取車預 1–1.5 小時。藍湖訂近中午嘅時段，有行李寄存。'],
 ['黃金圈・塞里雅蘭瀑布','08:30','shor',['bruar','geysir','selj'],'Seljalandsfoss 傍晚光線最靚。'],
 ['南岸・Katla 冰洞','08:30','shor',['skoga','katla','reyn','yoda'],'Katla 冰洞喺 Vík 集合，訂朝早班，團約 3 小時。'],
 ['峽谷・冰川徒步・冰河湖','07:30','hjok',['fjadr','skaft','mula','fjalls','jokul','diamond'],'冰川徒步先訂，其他跟住集合時間排。Múlagljúfur 可選，落後就跳過。'],
 ['東部・塞濟斯菲厄澤','08:30','n1001',['seydis'],''],
 ['玄武岩峽谷・米湖','08:00','laug',['studl','myvat'],''],
 ['犀牛石・斯奈山半島・返首都','08:00','thingh',['hvits','ytri','kirkju'],''],
 ['朗格冰川冰隧道','08:30','thingh',['lang'],'喺 Húsafell 集合，訂近中午嘅時段，團約 3 小時。'],
 ['天空溫泉・回程','11:30','kef',['sky'],'Sky Lagoon 揀 16:00 前完嘅時段。20:00 起飛，17:30 前到機場還車。']]}};
