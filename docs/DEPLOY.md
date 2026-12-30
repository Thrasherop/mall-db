# Setting it up on the server

The mall must be in the network `mall-worlds` (it is, if Block Worlds works) and new enough to serve `/floor.json` and `/arcade/scores.json`. Its own compose file, nginx and certificates stay as they are.

1. Here: `sh tools/pack.sh` makes `release/shared-<version>.tar.gz` and prints its checksum. Copy both files to the server and compare with `sha256sum`.
2. **Server:** unpack it beside the mall's folder: `tar -xzf shared-<version>.tar.gz`. That makes `shared/`.
3. In that folder:

   ```sh
   mkdir -p state
   printf 'UID=%s\nGID=%s\n' "$(id -u)" "$(id -g)" > .env     # the container writes state/ as you
   docker compose build
   docker compose up -d
   ./shared status
   ```

   It should say how many games can have a table and that things can be put down. If it says the mall hasn't answered yet, wait ten seconds and look again.
4. Try it in the mall: win a prize at the claw, press G, and reload the page. The prize is still there.

**What the container can do:** write its own `state` folder, and read two public files from the mall. It runs as your user, has no internet, no ports and no other rights, and uses at most 96 MB of memory.
