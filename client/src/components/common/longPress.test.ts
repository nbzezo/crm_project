import { describe, expect, it, vi } from 'vitest';
import { LONG_PRESS_DELAY, createLongPress, movedTooFar, type LongPressTimer } from './longPress';

/* Dong ho gia: chi chay khi goi `tick`, de kiem soat thu tu su kien. */
function fakeClock() {
  let time = 0;
  let pending: { fn: () => void; at: number; id: number }[] = [];
  let nextId = 1;
  const timer: LongPressTimer = {
    set: (fn, ms) => {
      const id = nextId++;
      pending.push({ fn, at: time + ms, id });
      return id;
    },
    clear: (handle) => {
      pending = pending.filter((entry) => entry.id !== handle);
    },
  };
  const tick = (ms: number) => {
    time += ms;
    const due = pending.filter((entry) => entry.at <= time);
    pending = pending.filter((entry) => entry.at > time);
    due.forEach((entry) => entry.fn());
  };
  return { timer, tick, now: () => time };
}

function setup() {
  const clock = fakeClock();
  const onLongPress = vi.fn();
  const press = createLongPress({ onLongPress, timer: clock.timer, now: clock.now });
  return { press, onLongPress, tick: clock.tick };
}

describe('movedTooFar', () => {
  it('chi tinh la di chuyen khi vuot nguong', () => {
    expect(movedTooFar({ x: 0, y: 0 }, { x: 6, y: 8 })).toBe(false);
    expect(movedTooFar({ x: 0, y: 0 }, { x: 0, y: 11 })).toBe(true);
  });
});

describe('createLongPress', () => {
  it('giu du 500ms thi mo menu tai diem cham', () => {
    const { press, onLongPress, tick } = setup();
    press.start({ x: 40, y: 60 });
    tick(LONG_PRESS_DELAY - 1);
    expect(onLongPress).not.toHaveBeenCalled();
    tick(1);
    expect(onLongPress).toHaveBeenCalledWith({ x: 40, y: 60 });
  });

  it('nhac tay som la cham thuong: khong mo, khong nuot click', () => {
    const { press, onLongPress, tick } = setup();
    press.start({ x: 0, y: 0 });
    tick(300);
    press.end();
    tick(500);
    expect(onLongPress).not.toHaveBeenCalled();
    expect(press.takeClick()).toBe(false);
  });

  it('di chuyen qua 10px (cuon) thi huy; rung nhe thi khong', () => {
    const { press, onLongPress, tick } = setup();
    press.start({ x: 0, y: 0 });
    press.move({ x: 4, y: 5 });
    expect(press.isPending()).toBe(true);
    press.move({ x: 0, y: 14 });
    expect(press.isPending()).toBe(false);
    tick(1000);
    expect(onLongPress).not.toHaveBeenCalled();
  });

  it('pointercancel (trinh duyet bat dau cuon) huy bo dem', () => {
    const { press, onLongPress, tick } = setup();
    press.start({ x: 0, y: 0 });
    press.end();
    tick(1000);
    expect(onLongPress).not.toHaveBeenCalled();
  });

  it('sau cham giu, click khi nhac tay bi nuot dung mot lan', () => {
    const { press, tick } = setup();
    press.start({ x: 0, y: 0 });
    tick(LONG_PRESS_DELAY);
    press.end();
    expect(press.takeClick()).toBe(true);
    expect(press.takeClick()).toBe(false);
  });

  it('lan cham moi xoa co nuot click cu', () => {
    const { press, tick } = setup();
    press.start({ x: 0, y: 0 });
    tick(LONG_PRESS_DELAY);
    press.end();
    press.start({ x: 0, y: 0 });
    press.end();
    expect(press.takeClick()).toBe(false);
  });

  it('Android: contextmenu goc den SAU khi da mo -> bo qua, khong mo lan hai', () => {
    const { press, onLongPress, tick } = setup();
    press.start({ x: 0, y: 0 });
    tick(LONG_PRESS_DELAY);
    expect(press.takeContextMenu()).toBe(true);
    press.end();
    expect(press.takeContextMenu()).toBe(true);
    expect(onLongPress).toHaveBeenCalledTimes(1);
  });

  it('Android: contextmenu goc den TRUOC -> nhuong duong goc, huy bo dem, van nuot click', () => {
    const { press, onLongPress, tick } = setup();
    press.start({ x: 0, y: 0 });
    tick(450);
    expect(press.takeContextMenu()).toBe(false);
    tick(500);
    expect(onLongPress).not.toHaveBeenCalled();
    press.end();
    expect(press.takeClick()).toBe(true);
  });

  it('chuot phai binh thuong (khong co cham) khong bi chan va khong nuot click', () => {
    const { press } = setup();
    expect(press.takeContextMenu()).toBe(false);
    expect(press.takeClick()).toBe(false);
  });

  it('het thoi gian an han thi contextmenu sau do (vd Shift+F10) duoc mo', () => {
    const { press, tick } = setup();
    press.start({ x: 0, y: 0 });
    tick(LONG_PRESS_DELAY);
    press.end();
    tick(2000);
    expect(press.takeContextMenu()).toBe(false);
  });
});
