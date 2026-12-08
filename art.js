'use strict';
const Ink = (() => {
  function mushroom(ctx,x,y,scale,rotation,ink,fill) {
    ctx.save(); ctx.translate(x,y); ctx.rotate(rotation); ctx.scale(scale,scale);
    ctx.strokeStyle=ink; ctx.fillStyle=fill; ctx.lineWidth=1.2; ctx.lineJoin='round';
    function path(points,solid=false) {const shape=new Path2D(points); if(solid)ctx.fill(shape);ctx.stroke(shape);}
    path('M-4 -2 C-4 12 -3 29 -10 49 Q-6 57 5 50 C9 46 3 16 6 -2 Z',true);
    for(let line=0;line<6;line++){const offset=line*1.3-3;path('M'+offset+' 6 Q'+(offset+2)+' 29 '+(offset-2)+' '+(49-line%3*2));}
    path('M-40 0 C-36 -14 -18 -31 -3 -32 C13 -35 34 -16 42 -1 Q44 9 12 11 Q-18 14 -40 3 Z',true);
    path('M-40 1 Q-8 -6 42 0');
    for(let line=0;line<34;line++){const end=-38+line*2.32;const depth=2+9*Math.sin(Math.PI*line/33);path('M'+(end*.34)+' 1 Q'+(end*.77)+' '+(depth+.6)+' '+end+' '+(depth-1));}
    ctx.lineWidth=.55;
    for(let line=0;line<31;line++){const end=-38+line*2.54;const start=end*.3;const top=-29+Math.abs(start)*.44+(line%4)*2;path('M'+start+' '+top+' Q'+(end*.79)+' '+(top+6)+' '+end+' '+(-2-line%5));}
    ctx.restore();
  }
  function emblem(canvas,color){
    const ctx=canvas.getContext('2d');ctx.clearRect(0,0,80,80);ctx.fillStyle=color;
    ctx.fill(new Path2D('M9 46 Q12 25 28 18 Q40 12 52 19 Q67 26 71 46 Q58 51 43 49 L46 63 Q40 68 33 63 L36 49 Q21 51 9 46Z'));
    ctx.strokeStyle='#f1efdf';ctx.lineWidth=2.4;ctx.beginPath();ctx.moveTo(14,44);ctx.quadraticCurveTo(40,37,66,44);ctx.stroke();
    for(const [x,y,r] of [[30,30,3],[45,23,2.5],[54,33,3],[22,37,1.7]]){ctx.beginPath();ctx.arc(x,y,r,0,7);ctx.fillStyle='#f1efdf';ctx.fill();}
  }
  function renderArt(side){
    const canvas=document.getElementById('art'),ctx=canvas.getContext('2d');ctx.clearRect(0,0,460,360);
    const background=side===1?'#234638':'#693c35', ink=side===1?'#9da98a':'#c7a58b';
    ctx.save();ctx.translate(4,7);
    mushroom(ctx,328,157,2.1,.17,ink,background);mushroom(ctx,187,211,1.44,-.29,ink,background);mushroom(ctx,376,239,1.05,.44,ink,background);
    ctx.strokeStyle=ink;ctx.lineWidth=1.1;
    for(let line=0;line<51;line++){const x=120+line*5.9, y=307-Math.sin(line*.17)*7;ctx.beginPath();ctx.moveTo(x,y);ctx.quadraticCurveTo(x-(line%9),y-14,x+(line%11-5)*3,y-10-line%7*4);ctx.stroke();}
    ctx.restore();
  }
  return {emblem,renderArt};
})();
