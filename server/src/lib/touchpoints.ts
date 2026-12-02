/**
 * "Lan lien he cuoi" cua MOT co hoi / MOT khach, viet thang tren bang goc.
 *
 * Cung dinh nghia voi view `customer_touchpoints` (migrate-v76.sql); sua mot ben thi sua ca
 * ben kia — touchpoints.test.ts doi chieu hai cach tren moi co hoi va moi khach. Ly do khong
 * doc view o day: khi dieu kien la cot cua truy van ngoai (`i.deal_id = d.id`), SQLite khong
 * day dieu kien xuong tung nhanh UNION ALL ma quet ca `interactions` + `meeting_notes` va dung
 * chi muc tam moi lan chay (Tong quan 1,5–1,9 s o bo do 1x). Viet thang thi moi nhanh dung chi
 * muc deal_id / customer_id. Cau co tham so (`customer_id = ?`) van doc view binh thuong.
 *
 * `column` la ten cot cua truy van ngoai viet trong ma (vd. `d.id`), khong phai du lieu nguoi
 * dung. Bi danh ben trong mang tien to `tp_` de khong che bi danh cua truy van ngoai.
 */
const MEETING = `tp_m.purpose_key = 'meeting' AND tp_m.meeting_at IS NOT NULL
         AND tp_m.deleted_at IS NULL AND substr(tp_m.meeting_at, 1, 10) <= date('now', 'localtime')`;

/** MAX(occurred_at) cua mot co hoi: tuong tac + bien ban hop gan co hoi (moi nhanh cua view co deal_id). */
export function dealLastTouchSql(column: string): string {
  return `(SELECT MAX(tp.at) FROM (
      SELECT tp_i.occurred_at AS at FROM interactions tp_i WHERE tp_i.deal_id = ${column}
      UNION ALL
      SELECT tp_m.meeting_at FROM meeting_notes tp_m WHERE tp_m.deal_id = ${column} AND ${MEETING}
    ) tp)`;
}

/**
 * MAX(occurred_at) cua mot khach: khach cua bien ban lay gan thang -> qua co hoi -> qua du an.
 * CROSS JOIN giu thu tu deals/projects truoc (theo chi muc customer_id) roi moi toi bien ban;
 * de SQLite tu chon thi no duyet moi bien ban khong gan khach cho tung khach.
 */
export function customerLastTouchSql(column: string): string {
  return `(SELECT MAX(tp.at) FROM (
      SELECT tp_i.occurred_at AS at FROM interactions tp_i WHERE tp_i.customer_id = ${column}
      UNION ALL
      SELECT tp_m.meeting_at FROM meeting_notes tp_m WHERE tp_m.customer_id = ${column} AND ${MEETING}
      UNION ALL
      SELECT tp_m.meeting_at FROM deals tp_d CROSS JOIN meeting_notes tp_m ON tp_m.deal_id = tp_d.id
       WHERE tp_d.customer_id = ${column} AND tp_m.customer_id IS NULL AND ${MEETING}
      UNION ALL
      SELECT tp_m.meeting_at FROM projects tp_p CROSS JOIN meeting_notes tp_m ON tp_m.project_id = tp_p.id
       WHERE tp_p.customer_id = ${column} AND tp_m.customer_id IS NULL AND tp_m.deal_id IS NULL
         AND ${MEETING}
    ) tp)`;
}
