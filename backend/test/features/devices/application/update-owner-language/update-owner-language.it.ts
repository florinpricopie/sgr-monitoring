import assert from 'node:assert/strict';
import { test } from 'node:test';
import { changes } from '../../../../support/persistence';
import { devicesFixture } from '../devices.fixture';

test('changing email language leaves overdue command state alone', async t => {
  const { database, overdueCommand, updateLanguage } = await devicesFixture(t);
  const deviceId = 'sgr-01';
  const { commands, commandId } = await overdueCommand(deviceId);

  assert.deepEqual(await updateLanguage.execute({ deviceId, language: 'en' }), { kind: 'saved', ownerLanguage: 'en' });
  const { rows } = await database.query('SELECT status_id FROM device_commands WHERE id = $1', [commandId]);
  assert.equal(rows[0].status_id, 1);
  assert.equal((await commands.find(deviceId, commandId))?.status, 'pending');
});

test('only an actual language change invalidates device detail', async t => {
  const { database, details, updateLanguage } = await devicesFixture(t);
  const deviceId = 'sgr-03';
  const save = (language: string) => updateLanguage.execute({ deviceId, language });

  assert.equal((await save('ro')).kind, 'saved');
  assert.deepEqual(await changes(database), []);
  await save('en');
  assert.equal((await save('en')).kind, 'saved');
  assert.equal((await details.execute({ deviceId }, { ownerLanguage: true }))?.ownerLanguage, 'en');
  assert.equal((await details.execute({ deviceId: 'sgr-01' }, { ownerLanguage: true }))?.ownerLanguage, 'ro');
  assert.deepEqual(await changes(database), ['sgr-03:detail']);
});

test('a missing device does not schedule an update', async t => {
  const { database, updateLanguage } = await devicesFixture(t);
  const result = await updateLanguage.execute({ deviceId: 'missing', language: 'en' });
  assert.equal(result.kind, 'device-not-found');
  assert.deepEqual(await changes(database), []);
});
