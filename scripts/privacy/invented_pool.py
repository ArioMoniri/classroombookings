"""Invented Turkish names for ``pseudonymise_fixtures.py``: a wide pool, far larger than what one run uses.

Surnames are put together from nature and craft words, so they read like Turkish surnames without being copied from
anybody's list; given names are common dictionary names plus the usual two-part ones ("Ay" + "su"). The script drops
at run time every pool word that also occurs in the data it replaces.
"""

from __future__ import annotations

_SURNAME_HEADS = (
    "Ak Alt Ay Bal Boz Bol Çam Çay Çiçek Dağ Deniz Duman El Gök Gül Gün Işık İnce Kara Kır Kızıl Koç Kum Kuş Kuzu "
    "Öz Pek Sarı Sağ Selvi Söğüt Şen Taş Tek Tok Tuna Ulu Uz Ün Yal Yayla Yazı Yeşil Yol Bağ Ceviz Çakıl Çınar Demet "
    "Eğin Fındık Gümüş Güz Harman Irmak Kavak Kaynak Keçi Kestane Köprü Küçük Mavi Meşe Orman Pınar Sazlı Sülün Tarla "
    "Tepe Tuğ Üzüm Zeytin"
).split()
_SURNAME_TAILS = (
    "bağ bahçe baş çalı çay çınar dal dere el er göl gün han ırmak kaya kol köprü kuş oba ova pınar soy su tan taş "
    "tepe yaka yaprak yel yol yurt sel gür türk kıran söken eken dizen ören bilir sever gezer yazan süren"
).split()
_SURNAME_SHORT = (
    "Bağ Çal Çıt Dal Dut Gem Göz Han Kır Kum Küp Nar Or Oy Pak Saz Sel Sur Süt Taç Tay Toy Tuz Tün Yel Zil Ada Arı "
    "Asa Ayı Çam Çit Dağ Defne Dere Dizi Duru Ekin Erik Fener Gölge Güğüm Halat Kalem Kapı Kazan Kekik Kepçe Kiraz "
    "Kitap Koru Kova Kökçü Kuyu Limon Mısır Nane Nehir Okçu Oluk Orak Örs Pamuk Reyhan Sandal Sedir Sepet Simit "
    "Sümbül Şerit Tekne Tırpan Tülin Ütücü Vadi Yaprak Yelken Yonca Zambak Çıngı Çömlek Dümen Eğrek Hızar Işıtan "
    "Kıyı Köşk Lüle Mızrak Çöl Düş Güç Sır Kın İz İri Süs Üç Öğün Çiğ Gıcır Tını"
).split()
_CRAFTS = (
    "Balıkçı Bakırcı Boyacı Camcı Çorapçı Çömlekçi Dokumacı Fenerci Fırıncı Halıcı Helvacı İpekçi Kalaycı Kavafçı "
    "Kayıkçı Kazancı Keçeci Kilimci Kömürcü Kutucu Marangozcu Mumcu Nalıncı Oduncu Oymacı Pazarcı Saatçi Sandalcı "
    "Sedefçi Sepetçi Sobacı Şapkacı Şekerci Şerbetçi Taşçı Tuzcu Urgancı Üzümcü Yaycı Yorgancı Zeytinci Çıkrıkçı"
).split()

_GIVEN = (
    "Açelya Adnan Afet Agah Akif Alev Aliye Altan Asena Aslan Asya Atıf Atilla Aydan Aygün Ayla Aylin Aynur Aytaç "
    "Aziz Baki Baran Barış Bedia Bedri Behçet Behiye Bekir Belgin Bennu Beril Berke Berna Betigül Beste Bilal Bora "
    "Buket Burak Cahit Candan Cavidan Celal Cevdet Cihat Cüneyt Çağla Çetin Çınar Damla Defne Demir Didem Dilşad "
    "Dursun Ebru Edip Efsun Ekrem Elvan Emir Ercan Ercüment Erdal Erdinç Ergin Erhan Erol Ersin Ertuğrul Esat Eşref "
    "Faruk Faik Fazıl Fehmi Ferda Ferhat Feride Ferit Fethi Fikret Fuat Füsun Gaye Gediz Gonca Gökçe Gülay Gülçin "
    "Güliz Gülten Günay Gürkan Güven Hale Halil Haluk Hamdi Handan Haşim Hazal Hikmet Hüma Hürrem Hüseyin Ilgın Işın "
    "Itır İclal İhsan İlkay İlker İlknur İnanç İrfan İsmet Jale Kadir Kadriye Kayhan Kemal Kenan Kumru Kutay Lale "
    "Lamia Lebibe Leman Macit Mahir Mahmut Makbule Mazhar Mebrure Mediha Mehtap Melahat Mithat Muammer Mualla Muazzez "
    "Mukaddes Muzaffer Mücella Müge Mükerrem Münevver Müşerref Nadir Naciye Nalan Namık Necati Necla Neriman Nesrin "
    "Neşe Nevin Nevzat Nezahat Nihal Nihat Nimet Nurhan Nükhet Oktay Okan Orhan Oya Ömür Ömer Örsan Pakize Pembe "
    "Perihan Pervin Petek Poyraz Rauf Recep Refik Remzi Reşat Rıza Rüştü Rüya Sabri Sacide Sadık Safiye Saffet Sahir "
    "Sait Saliha Sedef Selahattin Selim Semiha Semra Serdal Seyfi Sezen Sırma Suna Suzan Süleyman Süreyya Şaban Şadiye "
    "Şakir Şeref Şermin Şükran Şükrü Şule Taner Tarkan Tayfun Teoman Tezcan Tijen Tomris Tuncay Türkan Uğurcan Ulvi "
    "Umur Ülker Ünal Vedat Veli Vildan Volkan Vural Yakup Yavuz Yegane Yeliz Yılmaz Yurdagül Yücel Zahide Zafer Zeki "
    "Zerrin Ziya Zuhal Züleyha Abdülkerim Bahattin Ebubekir Fahrettin Hayrünnisa Nurettin Sabahattin Şemsettin Efe "
    "Ela Ali Arda Eda Can Nil Su Ege İpar Işıtan Ayhan Kıymet Yıldız Fırat Kısmet Mısra Naşit Iraz"
).split()
_GIVEN_HEADS = "Ay Gül Nur Can Naz Gün Öz Şen Alp Er Tan Kut İl Işıl Su Bil Tuğ Gök Bir Sev Ay Mah Şah Türk Yur".split()
_GIVEN_TAILS = (
    "nur gül su naz can han kan er tan alp şen gün ten han bike sel sun şah dan kız kut çe berk soy men gen seli "
    "doğan demet perver nihal melek"
).split()


def _join(heads: list[str], tails: list[str]) -> set[str]:
    return {h + t for h in heads for t in tails if h.lower()[-1] != t[0] and h.lower() != t}


SURNAMES: tuple[str, ...] = tuple(
    sorted(_join(_SURNAME_HEADS, _SURNAME_TAILS) | set(_SURNAME_SHORT) | set(_CRAFTS) | {c + "oğlu" for c in _CRAFTS})
)
GIVEN: tuple[str, ...] = tuple(sorted(set(_GIVEN) | _join(_GIVEN_HEADS, _GIVEN_TAILS)))
