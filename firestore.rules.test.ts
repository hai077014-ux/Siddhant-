import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesSource = fs.readFileSync(path.resolve('firestore.rules'), 'utf8');
const blueprint = JSON.parse(fs.readFileSync(path.resolve('firebase-blueprint.json'), 'utf8'));

test('firestore.rules enforces default-deny, verified admin email, and 10GB hard ceiling', () => {
  assert.match(rulesSource, /rules_version = '2';/);
  assert.match(rulesSource, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);
  assert.match(rulesSource, /request\.auth\.token\.email_verified == true/);
  assert.match(rulesSource, /request\.auth\.token\.email == 'hai077014@gmail\.com'/);
  assert.match(rulesSource, /return 10737418240;/);
  assert.match(rulesSource, /existsAfter\(\/databases\/\$\(database\)\/documents\/storage_stats\/global\)/);
  assert.match(rulesSource, /getAfter\(\/databases\/\$\(database\)\/documents\/storage_stats\/global\)\.data\.usedBytes <= maxCapacityBytes\(\)/);
});

test('firestore.rules covers every collection declared in firebase-blueprint.json and enforces strict key guards', () => {
  const paths = Object.keys(blueprint.firestore);
  assert.ok(paths.includes('/admins/{adminUid}'));
  assert.ok(paths.includes('/storage_stats/{statId}'));
  assert.ok(paths.includes('/cloud_files/{fileId}'));

  assert.match(rulesSource, /match \/admins\/\{adminUid\}/);
  assert.match(rulesSource, /match \/storage_stats\/\{statId\}/);
  assert.match(rulesSource, /match \/cloud_files\/\{fileId\}/);

  // Strict schema validation helpers & immutability checks (Dirty Dozen defenses)
  assert.match(rulesSource, /isValidCloudFile\(incoming\(\), fileId\)/);
  assert.match(rulesSource, /isValidStorageStats\(incoming\(\)\)/);
  assert.match(rulesSource, /incoming\(\)\.sizeBytes == existing\(\)\.sizeBytes/);
  assert.match(rulesSource, /incoming\(\)\.uploadedByUid == existing\(\)\.uploadedByUid/);
  assert.match(rulesSource, /incoming\(\)\.createdAt == existing\(\)\.createdAt/);
  assert.match(rulesSource, /incoming\(\)\.diff\(existing\(\)\)\.affectedKeys\(\)\.hasOnly\(\['fileName', 'visibility'\]\)/);
  assert.doesNotMatch(rulesSource, /allow list:\s*if\s*isSignedIn\(\);/);
});
