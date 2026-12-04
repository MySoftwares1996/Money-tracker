import { unlockVault } from '../../src/vault.js';
import * as LA from '../stubs/expo-local-authentication.mjs';
import { countsAsFail } from '../../src/securityCore.js';

export async function run({ ck, section }) {
  section('Unlocking Cards: only a really wrong try counts');
  LA.__setLevel(2);
  LA.__set(true, true, false);
  LA.__setError('authentication_failed');
  ck('a wrong finger or PIN counts as a wrong try', countsAsFail(await unlockVault('x')) === true);
  LA.__setError('user_cancel');
  ck('closing the prompt is not a wrong try', countsAsFail(await unlockVault('x')) === false);
  LA.__setError('not_available');
  ck('a prompt the phone could not show is not a wrong try', countsAsFail(await unlockVault('x')) === false);
  LA.__setError('timeout');
  ck('a time-out is not a wrong try', countsAsFail(await unlockVault('x')) === false);
  LA.__setError(undefined);
  LA.__set(true, true, true);
  ck('the right finger unlocks', (await unlockVault('x')).ok === true);
  LA.__setLevelThrows(true);
  LA.__set(true, true, true);
  ck('a phone that cannot say its lock level still asks and opens', (await unlockVault('x')).ok === true);
  LA.__set(true, true, false); LA.__setError('not_enrolled');
  ck('no lock set is told by the prompt', (await unlockVault('x')).unprotected === true);
  LA.__setLevelThrows(false); LA.__set(true, true, true); LA.__setError(undefined);
}
