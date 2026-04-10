/**
 * `siwe` / `@spruceid/siwe-parser` expect Node's `Buffer` (see apg-js). Load before any `siwe` import.
 */
import { Buffer } from 'buffer';

globalThis.Buffer = Buffer;
