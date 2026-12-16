import { beforeEach, describe, expect, it } from 'vitest';
import * as attachments from './attachments';
import * as chat from './chat';
import { memoryChatStore } from './chat-memory';
import { disposition, fileType } from './file-types';
import { memoryFiles } from './files';
import { deleteMessage, messageHistory, historyQuery, sendMessage } from './messages';

const ann = { username: 'ann', displayName: 'Ann' };
const bob = { username: 'bob', displayName: 'Bob' };
const room = 'angular~core';
const MB = 1024 * 1024;
const png = (size = 100) => {
  const b = new Uint8Array(size);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return b;
};
const pdf = (size = 100) => {
  const b = new Uint8Array(size);
  b.set([...'%PDF-1.7'].map((c) => c.charCodeAt(0)));
  return b;
};

describe('attachments', () => {
  let store: chat.ChatStore;
  let files: ReturnType<typeof memoryFiles>;
  const now = Date.parse('2026-12-16T12:00:00Z');
  beforeEach(async () => {
    store = memoryChatStore();
    files = memoryFiles();
    await chat.createCommunity(store, 'ann', { slug: 'angular', name: 'Angular' });
    await chat.createRoom(store, 'ann', { communityId: 'angular', slug: 'core', name: 'core', topic: '' });
    await chat.joinRoom(store, 'bob', room);
  });

  const upload = (name: string, data: Uint8Array, userId = 'ann', lifetime: '1h' | '1d' | '7d' | '30d' = '7d', at = now) =>
    attachments.upload(store, files, userId, userId === 'ann' ? ann : bob, room, { name, lifetime }, data, at);

  it('stores an allowed file and counts its size against the room', async () => {
    const a = await upload('photo.png', png(2 * MB));
    expect(a).toMatchObject({ name: 'photo.png', size: 2 * MB, contentType: 'image/png', expiresAt: '2026-12-23T12:00:00.000Z' });
    expect(files.stored.get(`${room}/${a.id}`)?.disposition).toMatch(/^inline;/);
    expect(await store.attachmentUsage(room)).toBe(2 * MB);
  });

  it('refuses files over 10 MB, empty files, and disallowed or disguised types', async () => {
    await expect(upload('big.png', png(10 * MB + 1))).rejects.toMatchObject({ status: 413 });
    await expect(upload('empty.png', new Uint8Array())).rejects.toMatchObject({ status: 400 });
    await expect(upload('page.html', new TextEncoder().encode('<html></html>'))).rejects.toMatchObject({ status: 415 });
    await expect(upload('logo.svg', new TextEncoder().encode('<svg/>'))).rejects.toMatchObject({ status: 415 });
    await expect(upload('fake.png', pdf())).rejects.toMatchObject({ status: 415 });
    expect(files.stored.size).toBe(0);
  });

  it('refuses non-members and rooms that turned attachments off', async () => {
    await expect(upload('a.png', png(), 'eve')).rejects.toMatchObject({ status: 403 });
    await chat.changeRoom(store, 'ann', room, { attachmentsAllowed: false });
    await expect(upload('a.png', png())).rejects.toMatchObject({ status: 403 });
  });

  it('never lets a room go over its quota, even when uploads race', async () => {
    const tries = Array.from({ length: 25 }, (_, i) => upload(`f${i}.pdf`, pdf(9 * MB)).then(() => true, () => false));
    const stored = (await Promise.all(tries)).filter(Boolean).length;
    expect(stored).toBe(22);
    expect(await store.attachmentUsage(room)).toBe(22 * 9 * MB);
    await expect(upload('one-more.pdf', pdf(9 * MB))).rejects.toMatchObject({ status: 409 });
  });

  it('sends a file with or without text, once', async () => {
    const a = await upload('report.pdf', pdf());
    const m = await sendMessage(store, 'ann', ann, room, { text: '', attachmentId: a.id }, now);
    expect(m.attachment).toMatchObject({ id: a.id, name: 'report.pdf', expiresAt: a.expiresAt });
    await expect(sendMessage(store, 'ann', ann, room, { text: 'again', attachmentId: a.id }, now)).rejects.toMatchObject({ status: 409 });
    await expect(sendMessage(store, 'bob', bob, room, { text: 'mine', attachmentId: a.id }, now)).rejects.toMatchObject({ status: 404 });
    const page = await messageHistory(store, 'bob', room, historyQuery.parse({}));
    expect(page.messages[0].attachment?.name).toBe('report.pdf');
  });

  it('gives members a short download link, and nobody one after removal', async () => {
    const a = await upload('report.pdf', pdf());
    expect((await attachments.link(store, files, 'bob', room, a.id, undefined, now)).url).toContain(a.id);
    await expect(attachments.link(store, files, 'eve', room, a.id, undefined, now)).rejects.toMatchObject({ status: 403 });
    await attachments.removeEarly(store, files, 'ann', room, a.id, now);
    await expect(attachments.link(store, files, 'bob', room, a.id, undefined, now)).rejects.toMatchObject({ status: 404 });
  });

  it('removes expired files, shows the message as removed and frees the space exactly once', async () => {
    const a = await upload('soon.pdf', pdf(MB), 'ann', '1h');
    const keep = await upload('later.pdf', pdf(MB), 'ann', '7d');
    const m = await sendMessage(store, 'ann', ann, room, { text: 'see this', attachmentId: a.id }, now);
    await sendMessage(store, 'ann', ann, room, { text: '', attachmentId: keep.id }, now);
    expect(await attachments.sweepAttachments(store, files, now + 30 * 60_000)).toEqual([]);
    const changed = await attachments.sweepAttachments(store, files, now + 61 * 60_000);
    expect(changed).toHaveLength(1);
    expect(changed[0]).toMatchObject({ id: m.id, text: 'see this', attachment: { removedReason: 'expired' } });
    expect(await store.attachmentUsage(room)).toBe(MB);
    expect(files.stored.has(`${room}/${a.id}`)).toBe(false);
    expect(await attachments.sweepAttachments(store, files, now + 62 * 60_000)).toEqual([]);
    expect(await store.attachmentUsage(room)).toBe(MB);
  });

  it('sweeps files that were uploaded but never sent', async () => {
    await upload('forgotten.pdf', pdf(MB));
    expect(await attachments.sweepAttachments(store, files, now + 10 * 60_000)).toEqual([]);
    await attachments.sweepAttachments(store, files, now + 16 * 60_000);
    expect(await store.attachmentUsage(room)).toBe(0);
    expect(files.stored.size).toBe(0);
  });

  it('carries on when one file cannot be removed', async () => {
    await upload('a.pdf', pdf(), 'ann', '1h');
    await upload('b.pdf', pdf(), 'ann', '1h');
    const del = files.delete;
    let calls = 0;
    files.delete = async (path) => {
      if (calls++ === 0) throw new Error('storage unavailable');
      return del(path);
    };
    const errors: string[] = [];
    await attachments.sweepAttachments(store, files, now + 2 * 3_600_000, (id) => errors.push(id));
    expect(errors).toHaveLength(1);
    expect((await store.listAttachments(room)).length).toBe(1);
  });

  it('opens images and PDFs in the browser, and only downloads anything else', async () => {
    const report = await upload('report.pdf', pdf());
    const zip = new Uint8Array(100);
    zip.set([0x50, 0x4b, 0x03, 0x04]);
    const archive = await upload('all.zip', zip);
    const url = async (id: string, mode: 'open' | 'download') => decodeURIComponent((await attachments.link(store, files, 'bob', room, id, { mode }, now)).url);
    expect(await url(report.id, 'open')).toContain('rscd=inline;');
    expect(await url(report.id, 'download')).toContain('rscd=attachment;');
    expect(await url(archive.id, 'open')).toContain('rscd=attachment;');
  });

  it('lets the sender and moderators remove a file early, but not other members', async () => {
    const a = await upload('mine.pdf', pdf(MB), 'bob');
    await sendMessage(store, 'bob', bob, room, { text: '', attachmentId: a.id }, now);
    await chat.joinRoom(store, 'cat', room);
    await expect(attachments.removeEarly(store, files, 'cat', room, a.id, now)).rejects.toMatchObject({ status: 403 });
    const m = await attachments.removeEarly(store, files, 'ann', room, a.id, now);
    expect(m?.attachment?.removedReason).toBe('moderator');
    expect(await store.attachmentUsage(room)).toBe(0);
  });

  it('removes the file when its message is deleted', async () => {
    const a = await upload('x.pdf', pdf(MB));
    const m = await sendMessage(store, 'ann', ann, room, { text: 'x', attachmentId: a.id }, now);
    const deleted = await deleteMessage(store, 'ann', room, m.id, now);
    expect(deleted.attachment).toMatchObject({ removedReason: 'sender' });
    await attachments.discardWith(store, files, deleted, now);
    expect(await store.attachmentUsage(room)).toBe(0);
    expect(files.stored.size).toBe(0);
  });

  it('lists the room files with the space used', async () => {
    const a = await upload('x.pdf', pdf(MB));
    await upload('unsent.pdf', pdf(MB));
    await sendMessage(store, 'ann', ann, room, { text: '', attachmentId: a.id }, now);
    const listed = await attachments.roomFiles(store, 'bob', room);
    expect(listed).toMatchObject({ used: 2 * MB, quota: 200 * MB, files: [{ id: a.id, author: { displayName: 'Ann' } }] });
  });
});

describe('file types', () => {
  it('trusts the content, not the name alone', () => {
    expect(fileType('notes.txt', new TextEncoder().encode('hello'))?.contentType).toMatch(/^text\/plain/);
    expect(fileType('notes.txt', new Uint8Array([0, 1, 2]))).toBeUndefined();
    expect(fileType('setup.exe', new Uint8Array([0x4d, 0x5a]))).toBeUndefined();
  });

  it('names files safely in the download header', () => {
    expect(disposition('résumé "final".pdf', false)).toBe(
      `attachment; filename="r_sum_ _final_.pdf"; filename*=UTF-8''r%C3%A9sum%C3%A9%20%22final%22.pdf`,
    );
  });

  it('keeps file names short, plain and with their extension', () => {
    expect(attachments.cleanName('C:\\Users\\me\\photo.png')).toBe('photo.png');
    expect(attachments.cleanName(`${'a'.repeat(200)}.jpeg`)).toHaveLength(120);
    expect(attachments.cleanName(`${'a'.repeat(200)}.jpeg`).endsWith('.jpeg')).toBe(true);
  });
});
