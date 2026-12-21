// KrisFlyer Spontaneous Escapes — promotion data
//
// Source: Singapore Airlines KrisFlyer Spontaneous Escapes tables for the
// January 2027 cycle, as published 15 Dec 2026.
// Structure: PROMO (the cycle), DESTINATIONS (one per airport), ROUTES (one per
// airport + direction + cabin + operating airline).
//
// To refresh for next month, replace PROMO and ROUTES. DESTINATIONS rarely changes;
// add a row only when a new airport appears. Blackouts are days of the travel month.

export const PROMO = {
  status: 'live',        // 'ended' once booking closes and before the next round
  cycle: 'January 2027',
  bookOpen: '2026-12-15',
  bookClose: '2026-12-31',
  travelFrom: '2027-01-01',
  travelTo: '2027-01-31',
  travelYear: 2027,
  travelMonth: 1,          // 1-based
  travelDays: 31,
  discount: { SQ: 30, TR: 15 },
  sourceUrl: 'https://www.singaporeair.com/en_UK/sg/ppsclub-krisflyer/krisflyer-spontaneous-escapes/',
  compiled: '2026-12-21',
  terms: [
    'Discount applies to Saver awards only, on the selected flights listed for each route.',
    'Bookings are non-refundable and non-changeable once ticketed.',
    'Promotional award seats cannot be waitlisted — they are either open or they are not.',
    'Taxes, fees and carrier surcharges are paid in cash on top of the miles.',
    'There is no cap on how many Spontaneous Escapes bookings you may make.',
    'Several routes are discounted in one direction only, so a return trip may price at the normal Saver rate on the way back.'
  ]
};

// [code, city, country, region, lat, lon]
const D = [
  // ---- South East Asia ----
  ['DPS','Bali','Indonesia','South East Asia',-8.7482,115.1672],
  ['BKK','Bangkok','Thailand','South East Asia',13.6900,100.7501],
  ['BPN','Balikpapan','Indonesia','South East Asia',-1.2683,116.8946],
  ['BWN','Bandar Seri Begawan','Brunei','South East Asia',4.9442,114.9283],
  ['BKI','Kota Kinabalu','Malaysia','South East Asia',5.9372,116.0511],
  ['CEB','Cebu','Philippines','South East Asia',10.3075,123.9793],
  ['CGK','Jakarta','Indonesia','South East Asia',-6.1256,106.6559],
  ['DAD','Da Nang','Vietnam','South East Asia',16.0439,108.1994],
  ['DVO','Davao','Philippines','South East Asia',7.1255,125.6456],
  ['HAN','Hanoi','Vietnam','South East Asia',21.2212,105.8072],
  ['HDY','Hat Yai','Thailand','South East Asia',6.9332,100.3927],
  ['HKT','Phuket','Thailand','South East Asia',8.1132,98.3169],
  ['IPH','Ipoh','Malaysia','South East Asia',4.5680,101.0923],
  ['KBR','Kota Bharu','Malaysia','South East Asia',6.1668,102.2931],
  ['KCH','Kuching','Malaysia','South East Asia',1.4849,110.3469],
  ['KJT','Kertajati','Indonesia','South East Asia',-6.6489,108.1639],
  ['KNO','Medan','Indonesia','South East Asia',3.6422,98.8853],
  ['KUA','Kuantan','Malaysia','South East Asia',3.7754,103.2096],
  ['KUL','Kuala Lumpur','Malaysia','South East Asia',2.7456,101.7099],
  ['LBJ','Labuan Bajo','Indonesia','South East Asia',-8.4866,119.8891],
  ['LGK','Langkawi','Malaysia','South East Asia',6.3298,99.7287],
  ['LOP','Lombok','Indonesia','South East Asia',-8.7573,116.2767],
  ['MKZ','Malacca','Malaysia','South East Asia',2.2636,102.2518],
  ['MNL','Manila','Philippines','South East Asia',14.5086,121.0194],
  ['PDG','Padang','Indonesia','South East Asia',-0.7868,100.2807],
  ['PEN','Penang','Malaysia','South East Asia',5.2971,100.2770],
  ['PKU','Pekanbaru','Indonesia','South East Asia',0.4608,101.4445],
  ['PLM','Palembang','Indonesia','South East Asia',-2.8982,104.6999],
  ['PNH','Phnom Penh','Cambodia','South East Asia',11.5466,104.8441],
  ['PNK','Pontianak','Indonesia','South East Asia',-0.1507,109.4039],
  ['RGN','Yangon','Myanmar','South East Asia',16.9073,96.1332],
  ['SAI','Siem Reap','Cambodia','South East Asia',13.3667,103.8167],
  ['SGN','Ho Chi Minh City','Vietnam','South East Asia',10.8188,106.6520],
  ['SRG','Semarang','Indonesia','South East Asia',-6.9727,110.3749],
  ['SUB','Surabaya','Indonesia','South East Asia',-7.3798,112.7869],
  ['TJQ','Belitung','Indonesia','South East Asia',-2.7457,107.7547],
  ['UPG','Makassar','Indonesia','South East Asia',-5.0617,119.5541],
  ['USM','Koh Samui','Thailand','South East Asia',9.5479,100.0623],
  ['YIA','Yogyakarta','Indonesia','South East Asia',-7.9056,110.0575],
  // ---- North Asia ----
  ['CAN','Guangzhou','China','North Asia',23.3924,113.2988],
  ['CGO','Zhengzhou','China','North Asia',34.5197,113.8408],
  ['CJU','Jeju','South Korea','North Asia',33.5113,126.4930],
  ['CKG','Chongqing','China','North Asia',29.7192,106.6417],
  ['CSX','Changsha','China','North Asia',28.1892,113.2196],
  ['FOC','Fuzhou','China','North Asia',25.9351,119.6633],
  ['FUK','Fukuoka','Japan','North Asia',33.5859,130.4500],
  ['HAK','Haikou','China','North Asia',19.9349,110.4590],
  ['HGH','Hangzhou','China','North Asia',30.2295,120.4347],
  ['HKG','Hong Kong','Hong Kong SAR','North Asia',22.3080,113.9185],
  ['HND','Tokyo Haneda','Japan','North Asia',35.5494,139.7798],
  ['ICN','Seoul Incheon','South Korea','North Asia',37.4602,126.4407],
  ['KIX','Osaka Kansai','Japan','North Asia',34.4273,135.2440],
  ['KMG','Kunming','China','North Asia',25.1019,102.9292],
  ['KWE','Guiyang','China','North Asia',26.5385,106.8007],
  ['MFM','Macau','Macau SAR','North Asia',22.1496,113.5915],
  ['NKG','Nanjing','China','North Asia',31.7420,118.8622],
  ['NNG','Nanning','China','North Asia',22.6083,108.1722],
  ['NRT','Tokyo Narita','Japan','North Asia',35.7720,140.3929],
  ['OKA','Okinawa','Japan','North Asia',26.1958,127.6459],
  ['PEK','Beijing Capital','China','North Asia',40.0799,116.6031],
  ['PKX','Beijing Daxing','China','North Asia',39.5098,116.4105],
  ['PVG','Shanghai Pudong','China','North Asia',31.1443,121.8083],
  ['SHE','Shenyang','China','North Asia',41.6398,123.4833],
  ['SWA','Shantou','China','North Asia',23.4269,116.6786],
  ['SZX','Shenzhen','China','North Asia',22.6393,113.8106],
  ['TAO','Qingdao','China','North Asia',36.3614,120.0861],
  ['TFU','Chengdu Tianfu','China','North Asia',30.3125,104.4414],
  ['TPE','Taipei','Taiwan','North Asia',25.0777,121.2328],
  ['TSN','Tianjin','China','North Asia',39.1244,117.3464],
  ['WUH','Wuhan','China','North Asia',30.7838,114.2081],
  ['XIY',"Xi'an",'China','North Asia',34.4471,108.7516],
  // ---- West Asia & South Asia ----
  ['AMD','Ahmedabad','India','West Asia',23.0772,72.6347],
  ['BOM','Mumbai','India','West Asia',19.0887,72.8679],
  ['CJB','Coimbatore','India','West Asia',11.0297,77.0434],
  ['DAC','Dhaka','Bangladesh','West Asia',23.8433,90.3978],
  ['HYD','Hyderabad','India','West Asia',17.2403,78.4294],
  ['MLE','Male','Maldives','West Asia',4.1918,73.5291],
  ['TRZ','Tiruchirappalli','India','West Asia',10.7654,78.7097],
  // ---- South West Pacific ----
  ['ADL','Adelaide','Australia','South West Pacific',-34.9450,138.5306],
  ['BNE','Brisbane','Australia','South West Pacific',-27.3842,153.1175],
  ['CNS','Cairns','Australia','South West Pacific',-16.8858,145.7553],
  ['DRW','Darwin','Australia','South West Pacific',-12.4147,130.8767],
  ['MEL','Melbourne','Australia','South West Pacific',-37.6690,144.8410],
  ['PER','Perth','Australia','South West Pacific',-31.9403,115.9669],
  ['SYD','Sydney','Australia','South West Pacific',-33.9399,151.1753],
  ['WSI','Western Sydney','Australia','South West Pacific',-33.8800,150.7500],
  // ---- Europe ----
  ['AMS','Amsterdam','Netherlands','Europe',52.3105,4.7683],
  ['ATH','Athens','Greece','Europe',37.9364,23.9445],
  ['BCN','Barcelona','Spain','Europe',41.2974,2.0833],
  ['BRU','Brussels','Belgium','Europe',50.9014,4.4844],
  ['CDG','Paris CDG','France','Europe',49.0097,2.5479],
  ['CPH','Copenhagen','Denmark','Europe',55.6180,12.6560],
  ['FCO','Rome Fiumicino','Italy','Europe',41.8003,12.2389],
  ['FRA','Frankfurt','Germany','Europe',50.0379,8.5622],
  ['IST','Istanbul','Turkiye','Europe',41.2753,28.7519],
  ['LHR','London Heathrow','United Kingdom','Europe',51.4700,-0.4543],
  ['MAD','Madrid','Spain','Europe',40.4719,-3.5626],
  ['MUC','Munich','Germany','Europe',48.3537,11.7750],
  ['MXP','Milan Malpensa','Italy','Europe',45.6306,8.7281],
  ['ZRH','Zurich','Switzerland','Europe',47.4647,8.5492],
  // ---- USA ----
  ['JFK','New York JFK','United States','USA',40.6413,-73.7781],
  ['LAX','Los Angeles','United States','USA',33.9416,-118.4085],
  ['SEA','Seattle','United States','USA',47.4502,-122.3088],
  ['SFO','San Francisco','United States','USA',37.6213,-122.3790]
];

export const SIN = { code: 'SIN', city: 'Singapore', country: 'Singapore', lat: 1.3644, lon: 103.9915 };

export const DESTINATIONS = D.map(([code, city, country, region, lat, lon]) =>
  ({ code, city, country, region, lat, lon }));

export const DEST_BY_CODE = new Map(DESTINATIONS.map(d => [d.code, d]));

// ---------------------------------------------------------------------------
// ROUTES
// [ airport, direction, cabin, airline, escapeMiles, saverMiles, flights, blackoutDays ]
//   direction  'out' = Singapore to the destination
//              'in'  = destination to Singapore
//              '5th' = fifth-freedom sector that does not touch Singapore
//                      (a 9th element gives the true origin airport)
//   cabin      'Y' Economy | 'W' Premium Economy | 'J' Business
//   airline    'SQ' Singapore Airlines | 'TR' Scoot
//   blackout   days of the travel month, e.g. '1-5,10,22-24'; '' means none
// ---------------------------------------------------------------------------

const R = [

// ===== Business Class =====
['DPS','out','J','SQ',15400,22000,'SQ934 737-8 MAX (MAX RJ)','1,3,6-7,14,22-24'],
['DPS','in','J','SQ',15400,22000,'SQ947, SQ949 737-8 MAX (MAX RJ)','1-5'],
['BKK','out','J','SQ',17500,25000,'SQ706 A350 MH (2018 RJ), SQ714 787-10 (2018 RJ), SQ720 787-10 (2018 RJ)','15'],
['BKK','in','J','SQ',17500,25000,'SQ705 A350 MH (2018 RJ), SQ707 787-10 (2018 RJ), SQ719 787-10 (2018 RJ)','1-5,10,17,24,31'],
['HAN','in','J','SQ',17500,25000,'SQ191 A350 MH (2018 RJ)','1-10,13,15-17,21-22,25,27-28'],
['SGN','out','J','SQ',17500,25000,'SQ178 737-8 MAX Tue/Thu/Sat/Sun; SQ178 A350 MH Mon/Wed/Fri; SQ184 A350 LH (2013 J); SQ186 787-10; SQ188 737-8 MAX',''],
['SGN','in','J','SQ',17500,25000,'SQ177 737-8 MAX Tue/Thu/Sat/Sun; SQ177 A350 MH Mon/Wed/Fri; SQ185 787-10; SQ187 737-8 MAX','1-7,10,17,21'],
['CGK','out','J','SQ',15400,22000,'SQ950 777-300ER (2013 J), SQ952 A350 LH (2013 J)','1-13'],
['CGK','in','J','SQ',15400,22000,'SQ951 A350 MH (2018 RJ), SQ961/SQ963/SQ967 A350 LH (2013 J), SQ965 777-300ER (2013 J)','1-6'],
['KUL','out','J','SQ',15400,22000,'SQ106, SQ108 A350 LH (2013 J); SQ122, SQ126 A350 MH (2018 RJ)',''],
['KUL','in','J','SQ',15400,22000,'SQ103 737-8 MAX (MAX RJ), SQ105 A350 LH (2013 J), SQ107 A350 LH (2013 J)','2-3'],
['MNL','out','J','SQ',17500,25000,'SQ912 787-10 (2018 RJ)','1-10,12-13,15,17-18,27-30'],
['MNL','in','J','SQ',17500,25000,'SQ913, SQ917 787-10 (2018 RJ)','1-13,17-19,29'],
['HKT','out','J','SQ',17500,25000,'SQ724, SQ726 737-8 MAX (MAX RJ)','2,7-9,11-16,19,21-22,28-29'],
['HKT','in','J','SQ',17500,25000,'SQ723 737-8 MAX (MAX RJ)','1-10,15-16,18-21,23-25,27,30'],
['SUB','out','J','SQ',15400,22000,'SQ922, SQ928 787-10 (2018 RJ)','1-11'],
['SUB','in','J','SQ',15400,22000,'SQ923, SQ929 787-10 (2018 RJ); SQ927 737-8 MAX (MAX RJ)','1-5'],
['RGN','out','J','SQ',17500,25000,'SQ762 A350 MH (2018 RJ)',''],
['RGN','in','J','SQ',17500,25000,'SQ761 A350 MH (2018 RJ)',''],
['PKX','out','J','SQ',31500,45000,'SQ810 A350 MH (2018 RJ)',''],
['HGH','out','J','SQ',24850,35500,'SQ838 A350 MH (2018 RJ) most days; SQ838 787-10 (2018 RJ) Tue/Thu/Sun and 30 Jan','7,9'],
['HGH','in','J','SQ',24850,35500,'SQ839 A350 MH (2018 RJ) most days; SQ839 787-10 (2018 RJ) Mon/Wed/Fri and 31 Jan','1-13,15,17,27,30-31'],
['PVG','out','J','SQ',31500,45000,'SQ828 777-300ER (2013 J), SQ836 787-10 (2018 RJ)','1-3,11,29-31'],
['AMD','out','J','SQ',31500,45000,'SQ504 A350 MH (2018 RJ)','2-15,18'],
['DAC','out','J','SQ',31500,45000,'SQ446 787-10 (2018 RJ)',''],
['DAC','in','J','SQ',31500,45000,'SQ447 787-10 (2018 RJ)','6,10'],
['HYD','out','J','SQ',31500,45000,'SQ522 A350 MH (2018 RJ)','2-6,12,21,31'],
['ADL','in','J','SQ',50400,72000,'SQ276, SQ278 787-10 (2018 RJ)','1-17'],
['BNE','in','J','SQ',50400,72000,'SQ266 A350 LH (2013 J)','1-10'],
['DRW','in','J','SQ',29750,42500,'SQ252, SQ254 737-8 MAX (MAX RJ)','1-10'],

// ===== Premium Economy Class =====
['PEK','out','W','SQ',25200,36000,'SQ802 777-300ER',''],
['PEK','in','W','SQ',25200,36000,'SQ807 777-300ER','1-10'],
['HKG','out','W','SQ',19600,28000,'SQ874 A350 LH (1 Jan only), SQ882 A350 LH, SQ892 777-300ER, SQ894 A350 LH',''],
['HKG','in','W','SQ',19600,28000,'SQ883 A350 LH, SQ893 777-300ER, SQ895 A350 LH','1-5,10'],
['PVG','out','W','SQ',25200,36000,'SQ828 777-300ER, SQ830 A380',''],
['PVG','in','W','SQ',25200,36000,'SQ831 777-300ER, SQ833 A380','1-10'],
['BOM','out','W','SQ',25200,36000,'SQ424 A380','1-4,7,18,30'],
['AMS','out','W','SQ',52150,74500,'SQ324 777-300ER','1-18,29-31'],
['BRU','out','W','SQ',52150,74500,'SQ304 A350 LH','1-8'],
['BRU','in','W','SQ',52150,74500,'SQ303 A350 LH','1-9,14,25'],
['CPH','out','W','SQ',52150,74500,'SQ352 A350 LH','1-12,15-18,29'],
['FRA','out','W','SQ',52150,74500,'SQ326 777-300ER','2-10'],
['IST','out','W','SQ',36050,51500,'SQ392 A350 LH',''],
['IST','in','W','SQ',36050,51500,'SQ391 A350 LH','1-9,30'],
['LHR','out','W','SQ',52150,74500,'SQ308 A380','1-11,31'],
['MXP','out','W','SQ',52150,74500,'SQ356 A350 LH','2-11,17,23-24'],
['MUC','out','W','SQ',52150,74500,'SQ368 A350 LH','8'],
['CDG','out','W','SQ',52150,74500,'SQ338 A350 LH','1-5'],
['CDG','in','W','SQ',52150,74500,'SQ335 777-300ER, SQ337 A350 LH','1-11,16,24'],
['FCO','out','W','SQ',52150,74500,'SQ366 A350 LH','6-10,20,31'],
['NRT','5th','W','SQ',56350,80500,'SQ11 777-300ER','1-4,11-13,18','LAX'],
['JFK','out','W','SQ',59150,84500,'SQ24 A350 ULR','1-19'],

// ===== Economy Class =====
['DPS','out','Y','SQ',5600,8000,'SQ938 787-10 to 27 Jan, A350 MH from 28 Jan; SQ944 787-10 most days, 737-8 MAX on 12 Jan','21-22'],
['DPS','in','Y','SQ',5600,8000,'SQ949 737-8 MAX','1-5'],
['BPN','out','Y','TR',3825,4500,'All flights','1-5,19,23-26'],
['BPN','in','Y','TR',3825,4500,'All flights','1-4,16'],
['BKK','out','Y','SQ',9100,13000,'SQ706 A350 MH, SQ714 787-10, SQ720 787-10',''],
['BKK','in','Y','SQ',9100,13000,'SQ707, SQ713, SQ719 787-10','1-6,10,17-18,24,31'],
['TJQ','out','Y','TR',2125,2500,'All flights',''],
['TJQ','in','Y','TR',2125,2500,'All flights','1-5'],
['BWN','out','Y','SQ',5600,8000,'SQ148 737-8 MAX','1-11,14'],
['BWN','in','Y','SQ',5600,8000,'SQ147 737-8 MAX',''],
['CEB','out','Y','TR',5100,6000,'TR578',''],
['DAD','out','Y','SQ',9100,13000,'SQ176 737-8 MAX',''],
['DAD','in','Y','SQ',9100,13000,'SQ171, SQ175 737-8 MAX','1-6,8-12,16-18,22'],
['DVO','out','Y','TR',5100,6000,'All flights','1-12'],
['HAN','in','Y','SQ',9100,13000,'SQ191 A350 MH','1-13,16-17'],
['HDY','out','Y','TR',2125,2500,'All flights',''],
['HDY','in','Y','TR',2125,2500,'All flights','1-11'],
['SGN','out','Y','SQ',9100,13000,'SQ186 787-10, SQ188 737-8 MAX','14-15,29-30'],
['SGN','in','Y','SQ',9100,13000,'SQ177 737-8 MAX Tue/Thu/Sat/Sun; SQ177 A350 MH Mon/Wed/Fri; SQ187 737-8 MAX','1-14,16-17,19,21,23-24'],
['IPH','out','Y','TR',1275,1500,'All flights','28-31'],
['IPH','in','Y','TR',1275,1500,'All flights','1-11'],
['KJT','out','Y','TR',2125,2500,'All flights','9'],
['KJT','in','Y','TR',2125,2500,'All flights','2-12'],
['USM','out','Y','TR',8925,10500,'All flights','1-4'],
['KBR','out','Y','TR',1275,1500,'All flights','31'],
['KBR','in','Y','TR',1275,1500,'All flights','1-13,28-31'],
['BKI','out','Y','TR',1700,2000,'All flights','1-3,28-31'],
['BKI','in','Y','TR',1700,2000,'All flights','1-6,30-31'],
['KUL','out','Y','SQ',5600,8000,'SQ116, SQ128 737-8 MAX; SQ122, SQ126 A350 MH',''],
['KUL','out','Y','TR',1275,1500,'All flights','1-2,8-9,28-30'],
['KUL','in','Y','SQ',5600,8000,'SQ103 737-8 MAX, SQ105 A350 LH','1-3'],
['KUA','out','Y','TR',1275,1500,'All flights','29-31'],
['KUA','in','Y','TR',1275,1500,'All flights','1-3'],
['KCH','out','Y','TR',1700,2000,'All flights','1-3,27-31'],
['KCH','in','Y','TR',1700,2000,'All flights','1-4'],
['LBJ','out','Y','TR',8925,10500,'All flights','1-6'],
['LBJ','in','Y','TR',8925,10500,'All flights','1-13'],
['LGK','out','Y','TR',1275,1500,'All flights','1-3,29-31'],
['LGK','in','Y','TR',1275,1500,'All flights','1-6,23-31'],
['LOP','out','Y','TR',3825,4500,'All flights','1-4,27-31'],
['UPG','out','Y','TR',3825,4500,'All flights','1-12'],
['UPG','in','Y','TR',3825,4500,'All flights','3-12,19-21'],
['MKZ','out','Y','TR',1275,1500,'All flights','1,29-31'],
['MKZ','in','Y','TR',1275,1500,'All flights','1-3,31'],
['MNL','out','Y','SQ',9100,13000,'SQ914 787-10','1-11,15'],
['MNL','in','Y','SQ',9100,13000,'SQ913, SQ917 787-10','1-12,19'],
['KNO','out','Y','TR',3825,4500,'All flights','1-14,18-22'],
['KNO','in','Y','SQ',5600,8000,'SQ995 737-8 MAX','1-10,15-16'],
['KNO','in','Y','TR',3825,4500,'All flights','1-4'],
['PDG','out','Y','TR',2125,2500,'All flights','1-8'],
['PDG','in','Y','TR',2125,2500,'All flights','1-8'],
['PLM','out','Y','TR',3825,4500,'All flights','2-6'],
['PLM','in','Y','TR',3825,4500,'All flights','2,9'],
['PKU','out','Y','TR',2125,2500,'All flights','1-9'],
['PKU','in','Y','TR',2125,2500,'All flights','1-4,11'],
['PEN','out','Y','SQ',5600,8000,'SQ132, SQ138 737-8 MAX','1-2,29-31'],
['PEN','out','Y','TR',1275,1500,'All flights','1,28-31'],
['PEN','in','Y','SQ',5600,8000,'SQ131, SQ135 737-8 MAX','1-4,17'],
['PEN','in','Y','TR',1275,1500,'All flights','1-5,31'],
['PNH','out','Y','SQ',9100,13000,'SQ156, SQ158 737-8 MAX',''],
['PNH','in','Y','SQ',9100,13000,'SQ153 737-8 MAX','3'],
['HKT','out','Y','SQ',9100,13000,'SQ724, SQ736, SQ740 737-8 MAX',''],
['HKT','out','Y','TR',2125,2500,'All flights','1-2'],
['HKT','in','Y','SQ',9100,13000,'SQ723, SQ725, SQ727 737-8 MAX','1-9'],
['HKT','in','Y','TR',2125,2500,'All flights','1-13'],
['PNK','out','Y','TR',3825,4500,'All flights','2-9'],
['PNK','in','Y','TR',3825,4500,'All flights','2-4,9,18'],
['SRG','out','Y','TR',3825,4500,'All flights','1-3'],
['SRG','in','Y','TR',3825,4500,'All flights','2'],
['SAI','out','Y','SQ',9100,13000,'SQ166 737-8 MAX','2,9,15,18'],
['SUB','out','Y','SQ',5600,8000,'SQ922, SQ928 787-10','1-11'],
['SUB','in','Y','SQ',5600,8000,'SQ927 737-8 MAX, SQ929 787-10','1-5'],
['RGN','out','Y','SQ',9100,13000,'SQ762 A350 MH','1-3,9-10'],
['RGN','in','Y','SQ',9100,13000,'SQ761 A350 MH','1-5,9'],
['YIA','out','Y','TR',3825,4500,'All flights',''],
['YIA','in','Y','TR',3825,4500,'All flights','1-4'],
['PEK','out','Y','SQ',14350,20500,'SQ806 787-10','23,29'],
['PKX','out','Y','SQ',14350,20500,'SQ810 A350 MH',''],
['CSX','out','Y','TR',10200,12000,'All flights','27-31'],
['CSX','in','Y','TR',10200,12000,'All flights','1-4,23-31'],
['TFU','out','Y','SQ',10850,15500,'SQ842, SQ846 787-10','1,9,15-17,23,30'],
['CKG','out','Y','SQ',10850,15500,'SQ818 737-8 MAX','1,7-8,16,30'],
['FUK','out','Y','SQ',17850,25500,'SQ656 787-10','1-3,8-9,15-16'],
['FOC','out','Y','TR',10200,12000,'All flights','25-31'],
['FOC','in','Y','TR',10200,12000,'All flights','1-8,29-31'],
['CAN','out','Y','SQ',10850,15500,'SQ852 737-8 MAX to 29 Jan; SQ852 787-10 from 30 Jan','1,5-16,20-22'],
['CAN','out','Y','TR',5525,6500,'All flights','26-31'],
['KWE','out','Y','TR',10200,12000,'All flights',''],
['KWE','in','Y','TR',10200,12000,'All flights','1-4,29'],
['HAK','out','Y','TR',5525,6500,'All flights','28-31'],
['HGH','out','Y','SQ',10850,15500,'SQ838 A350 MH most days; SQ838 787-10 Tue/Thu/Sun and 30 Jan','21'],
['HGH','out','Y','TR',10200,12000,'All flights',''],
['HGH','in','Y','TR',10200,12000,'All flights','1-7,26-31'],
['HKG','out','Y','SQ',10850,15500,'SQ874 A350 LH to 1 Jan, A350 MH from 2 Jan; SQ898 787-10','1-3'],
['HKG','in','Y','SQ',10850,15500,'SQ895 A350 LH, SQ899 787-10','1-5'],
['CJU','out','Y','TR',10625,12500,'All flights',''],
['KMG','out','Y','TR',10200,12000,'All flights','30-31'],
['MFM','out','Y','TR',5525,6500,'All flights','9-11'],
['NKG','out','Y','TR',10200,12000,'All flights','23-30'],
['NKG','in','Y','TR',10200,12000,'All flights','1-4,23-31'],
['NNG','out','Y','TR',5525,6500,'All flights','30'],
['NNG','in','Y','TR',5525,6500,'All flights','1-11,23-30'],
['OKA','out','Y','TR',10625,12500,'All flights',''],
['KIX','out','Y','SQ',17850,25500,'SQ620, SQ622 787-10','1-3,9-10,16-17,23-24,29-31'],
['TAO','out','Y','TR',10200,12000,'All flights','29-31'],
['TAO','in','Y','TR',10200,12000,'All flights','1-6,29-31'],
['ICN','out','Y','SQ',17850,25500,'SQ600, SQ608 787-10; SQ612 A350 MH; SQ606 A350 MH 9-29 Jan, 787-10 on 1-8 and 30-31 Jan','9,16-17,23-25'],
['ICN','out','Y','TR',10625,12500,'All flights','1-4'],
['SWA','out','Y','TR',10200,12000,'All flights','5-16'],
['SHE','out','Y','TR',10200,12000,'All flights','26-31'],
['SZX','out','Y','SQ',10850,15500,'SQ856 737-8 MAX','7'],
['SZX','in','Y','SQ',10850,15500,'SQ857 737-8 MAX','1-12,17-18,23,25,30-31'],
['TPE','out','Y','SQ',10850,15500,'SQ876, SQ878 787-10',''],
['TPE','out','Y','TR',5525,6500,'TR872, TR874, TR892','29-31'],
['TSN','out','Y','TR',10200,12000,'All flights','30-31'],
['TSN','in','Y','TR',10200,12000,'All flights','1-5,12-31'],
['HND','out','Y','TR',10625,12500,'All flights','1-3'],
['NRT','out','Y','TR',10625,12500,'TR894','1-4'],
['WUH','out','Y','TR',10200,12000,'All flights','27-31'],
['WUH','in','Y','TR',10200,12000,'All flights','28-31'],
['XIY','out','Y','TR',10200,12000,'All flights','28-31'],
['XIY','in','Y','TR',10200,12000,'All flights','1-6,19-31'],
['CGO','out','Y','TR',10200,12000,'All flights','29-31'],
['CGO','in','Y','TR',10200,12000,'All flights','1-5,24-31'],
['CJB','out','Y','TR',6800,8000,'All flights','1-23,29-31'],
['DAC','out','Y','SQ',13300,19000,'SQ446 787-10',''],
['DAC','in','Y','SQ',13300,19000,'SQ447 787-10','1-4,9-10,12-16,18-19,31'],
['HYD','out','Y','SQ',13300,19000,'SQ522 A350 MH','1-5,9-14,16-22,25-26,30'],
['MLE','out','Y','SQ',13300,19000,'SQ438 A350 MH','5-21,23,29'],
['MLE','in','Y','SQ',13300,19000,'SQ431 A350 LH, SQ437 A350 MH','1-4,10,15-19,22-24,27,29-31'],
['TRZ','out','Y','TR',6800,8000,'All flights','1-17'],
['ADL','in','Y','SQ',20300,29000,'SQ276 787-10','1-21'],
['BNE','in','Y','SQ',20300,29000,'SQ236 A350 MH, SQ266 A350 LH','1-21'],
['CNS','in','Y','SQ',20300,29000,'SQ204 737-8 MAX','1-17'],
['DRW','in','Y','SQ',14350,20500,'SQ254 737-8 MAX','1-17'],
['MEL','in','Y','TR',10625,12500,'All flights','1-18'],
['PER','in','Y','SQ',14350,20500,'SQ224 787-10, SQ226 A350 MH','1-22'],
['PER','in','Y','TR',5525,6500,'All flights','1-18'],
['SYD','in','Y','TR',10625,12500,'All flights','1-18'],
['WSI','in','Y','SQ',20300,29000,'SQ262 A350 MH','1-23,29-30'],
['AMS','out','Y','SQ',30800,44000,'SQ324 777-300ER','1-10,15-16,22,29-30'],
['ATH','out','Y','TR',20400,24000,'All flights','1-15'],
['BCN','out','Y','SQ',30800,44000,'SQ388 A350 LH','1-11,31'],
['BCN','in','Y','SQ',30800,44000,'SQ387 A350 LH','1-11'],
['BRU','out','Y','SQ',30800,44000,'SQ304 A350 LH','1-11,15'],
['FRA','out','Y','SQ',30800,44000,'SQ326 777-300ER; SQ330 777-300ER Mon/Wed/Fri, A350 LH Tue/Thu/Sun','2-12,22-23,28-31'],
['FRA','in','Y','SQ',30800,44000,'SQ325 777-300ER; SQ329 777-300ER Mon/Wed/Fri, A350 LH Tue/Thu/Sun','1-5,15-31'],
['IST','out','Y','SQ',22400,32000,'SQ392 A350 LH','9,30'],
['IST','in','Y','SQ',22400,32000,'SQ391 A350 LH','1-6,16,22-23'],
['LHR','out','Y','SQ',30800,44000,'SQ308 A380, SQ318 777-300ER','1-12,15-17'],
['LHR','in','Y','SQ',30800,44000,'SQ317 A380','1-10,30'],
['MAD','out','Y','SQ',30800,44000,'SQ388 A350 LH','1-11,31'],
['MAD','in','Y','SQ',30800,44000,'SQ387 A350 LH','1-11'],
['MXP','out','Y','SQ',30800,44000,'SQ356 A350 LH','1-12,16'],
['MXP','in','Y','SQ',30800,44000,'SQ355 A350 LH','1-16,23'],
['MUC','out','Y','SQ',30800,44000,'SQ328, SQ368 A350 LH','2-10,16-17,23-24,30-31'],
['MUC','in','Y','SQ',30800,44000,'SQ327, SQ367 A350 LH','1-5,16-17,23-24,28-31'],
['CDG','out','Y','SQ',30800,44000,'SQ338 A350 LH','1-7'],
['CDG','in','Y','SQ',30800,44000,'SQ335 777-300ER, SQ337 A350 LH','1-20,29-30'],
['FCO','out','Y','SQ',30800,44000,'SQ366 A350 LH','6-22,27,31'],
['ZRH','out','Y','SQ',30800,44000,'SQ346 777-300ER','1-18,21-24,29-31'],
['ZRH','in','Y','SQ',30800,44000,'SQ345 777-300ER','1-10,22-23,28-31'],
['LAX','out','Y','SQ',30800,44000,'SQ36, SQ38 A350 LH','1-19,23,25,30'],
['NRT','5th','Y','SQ',29750,42500,'SQ11 777-300ER','1-7,10,18-31','LAX'],
['SFO','out','Y','SQ',30800,44000,'SQ32 A350 LH','1-21,24-25'],
['SEA','out','Y','SQ',30800,44000,'SQ28 A350 LH','1-19']
];

export const CABINS = {
  Y: { code: 'Y', name: 'Economy',         short: 'Econ' },
  W: { code: 'W', name: 'Premium Economy', short: 'Prem' },
  J: { code: 'J', name: 'Business',        short: 'Biz'  }
};

export const AIRLINES = {
  SQ: { code: 'SQ', name: 'Singapore Airlines' },
  TR: { code: 'TR', name: 'Scoot' }
};

/** '1-5,10,22-24' -> [1,2,3,4,5,10,22,23,24] */
function parseBlackout(spec) {
  if (!spec) return [];
  const days = [];
  for (const part of spec.split(',')) {
    const [a, b] = part.split('-').map(n => parseInt(n, 10));
    for (let d = a; d <= (b === undefined ? a : b); d++) days.push(d);
  }
  return days;
}

/** [1,2,3,5,9,10] -> '1-3, 5, 9-10' */
export function formatDays(days, month) {
  if (!days.length) return '';
  const out = [];
  let start = days[0], prev = days[0];
  for (let i = 1; i <= days.length; i++) {
    if (days[i] === prev + 1) { prev = days[i]; continue; }
    out.push(start === prev ? String(start) : start + '\u2013' + prev);
    start = prev = days[i];
  }
  return out.join(', ') + (month ? ' ' + month : '');
}

export const ROUTES = R.map(([code, dir, cabin, airline, miles, saver, flights, blackout, origin], i) => {
  const dest = DEST_BY_CODE.get(code);
  if (!dest) throw new Error('Unknown airport code in ROUTES: ' + code);
  const blackoutDays = parseBlackout(blackout);
  const from = dir === 'out' ? SIN : (dir === '5th' ? DEST_BY_CODE.get(origin) : dest);
  const to   = dir === 'out' ? dest : (dir === '5th' ? dest : SIN);
  return {
    id: i,
    dest, code, dir, cabin, airline,
    miles, saver,
    saved: saver - miles,
    pct: Math.round((1 - miles / saver) * 100),
    flights,
    blackoutSpec: blackout,
    blackoutDays,
    blackoutSet: new Set(blackoutDays),
    openDays: PROMO.travelDays - blackoutDays.length,
    from, to,
    city: dest.city,
    country: dest.country,
    region: dest.region,
    cabinName: CABINS[cabin].name,
    airlineName: AIRLINES[airline].name,
    dirLabel: dir === 'out' ? 'Singapore \u2192 ' + dest.city
            : dir === 'in'  ? dest.city + ' \u2192 Singapore'
            : from.city + ' \u2192 ' + dest.city
  };
});

export const ROUTES_BY_CODE = DESTINATIONS.reduce((m, d) => {
  m.set(d.code, ROUTES.filter(r => r.code === d.code));
  return m;
}, new Map());
