import { fmtDate } from '../../utils/dates.js';

// 9:16. Leave the top and bottom open for the Story controls and stickers.
export function drawStory(canvas, { date, end, count, bookings, checkedOnly, clients, pets }) {
  const c = canvas.getContext('2d');
  const ink = '#20372e', cream = '#fff8e5', lime = '#deef84';
  const circle = (x,y,w,h,color,angle=0) => {
    c.fillStyle = color;
    c.beginPath();
    c.ellipse(x,y,w,h,angle,0,Math.PI*2);
    c.fill();
  };
  const text = (value,y,size,color=ink,weight=700) => {
    c.font = weight + ' ' + size + 'px Arial, sans-serif';
    c.fillStyle = color;
    c.textAlign = 'center';
    c.fillText(value,540,y,920);
  };
  const paw = (x,y,rotation) => {
    c.save();
    c.translate(x,y);
    c.rotate(rotation);
    circle(0,12,31,22,ink);
    for (const i of [-1.5,-.5,.5,1.5]) circle(i*23,Math.abs(i)*16-40,10,15,ink,i*.26);
    c.restore();
  };
  c.fillStyle = lime;
  c.fillRect(0,0,1080,1920);
  c.fillStyle = cream;
  c.beginPath();
  c.roundRect(55,216,970,1460,124);
  c.fill();
  paw(185,372,-.5);
  paw(895,372,.5);
  text('PET CARE OPERATIONS',388,42);
  text(end ? fmtDate(date) + " – " + fmtDate(end) : fmtDate(date),500,end ? 48 : 56,ink,500);
  text(String(count),890,395);
  text(count === 1 ? 'pet visit' : 'pet visits',1000,95);
  text(checkedOnly ? 'CHECKED OFF' : 'SCHEDULED',1092,44,'#42654b');
  if (clients !== undefined) text(clients + (clients === 1 ? ' linked client' : ' linked clients') +
    ' · ' + pets + (pets === 1 ? ' pet on file' : ' pets on file'),1172,44,ink,500);
  else text(bookings + (bookings === 1 ? ' booking' : ' bookings'),1172,50,ink,500);

  // A dog and a cat, drawn locally so no network or client photo is needed.
  for (const cat of [false,true]) {
    c.save();
    c.translate(cat ? 720 : 360,1430);
    c.rotate(cat ? .09 : -.09);
    const fur = cat ? '#8fa3ad' : '#f7b259';
    for (const side of [-1,1]) {
      if (cat) {
        c.fillStyle = fur;
        c.beginPath();
        c.moveTo(side*145,-12);
        c.lineTo(side*137,-178);
        c.lineTo(side*24,-94);
        c.fill();
        c.fillStyle = '#eebfb6';
        c.beginPath();
        c.moveTo(side*126,-66);
        c.lineTo(side*121,-140);
        c.lineTo(side*68,-98);
        c.fill();
      } else circle(side*143,-21,56,119,'#a45a36',side*.32);
    }
    circle(0,0,158,132,fur);
    circle(0,45,79,58,cream);
    for (const side of [-1,1]) {
      if (cat) circle(side*67,-20,25,27,'#c5e07e');
      circle(side*67,-18,cat ? 9 : 12,cat ? 21 : 18,ink);
      if (cat) for (const y of [22,48]) circle(side*130,y,57,3,ink,side*(y-35)/95);
      circle(side*35,27,36,32,ink);
      circle(side*35,18,38,34,cream);
    }
    circle(0,10,cat ? 18 : 27,16,ink);
    c.restore();
  }
}
