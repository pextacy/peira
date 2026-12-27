// Reads a file that the visitor chose. No React here.
import { PeiraError } from '../../chain/errors.ts'

/** The text of a file that should be short. Backups and device files grow with use, so they need a larger `most`, in bytes. */
export async function readSmall(file: File, most = 200_000): Promise<string> {
  if (file.size > most) throw new PeiraError('This file is too large to be one of Peira’s.')
  return file.text()
}
