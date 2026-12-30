// name and number for the back of the jersey: 1024 px = 0.56 m
const s = require(process.argv[2] + '/sharp'), t = (y, z, w, k) => `<text x="512" y="${y}" text-anchor="middle" font-family="Arial Black, Arial" font-weight="900" font-style="italic" font-size="${z}" letter-spacing="${k}" fill="#f4f6f4" stroke="#101a30" stroke-width="${w}" paint-order="stroke">`;
s(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024">${t(340, 92, 12, 3)}PIPPO</text>${t(690, 370, 22, -16)}77</text></svg>`)).png().toFile(process.argv[3]);
