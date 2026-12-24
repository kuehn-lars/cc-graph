// What a recording may not carry into this public repository: the home folder, and the names of the account's connectors.
import { homedir } from 'node:os'

const home = homedir()
export const redact = text =>
  text.replaceAll(home, '/home/user').replaceAll(home.replace(/[/\\]/g, '-'), '-home-user').replace(/claude_ai_\w+?(?=__|\b)/g, 'connected_server')
