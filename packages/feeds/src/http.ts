/** 外部APIが 2xx 以外を返したとき。呼び出し側が本文を使えるように、切り詰めずに持つ */
export class FeedHttpError extends Error {
  readonly status: number;
  readonly body: string;

  constructor(status: number, body: string) {
    super(`HTTP ${status} ${body.slice(0, 200)}`);
    this.status = status;
    this.body = body;
  }
}
