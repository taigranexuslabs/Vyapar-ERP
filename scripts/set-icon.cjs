const path = require('node:path')

async function main() {
  const { rcedit } = await import('rcedit')
  const root = path.resolve(__dirname, '..')
  const appDir = process.argv[2]
    ? path.resolve(root, process.argv[2])
    : path.join(root, 'release', 'win-unpacked')
  const executable = path.join(appDir, 'Vyapar ERP.exe')
  const icon = path.join(root, 'Logo2.ico')
  await rcedit(executable, { icon })
  console.log(`Applied Logo2.ico to ${executable}`)
}

main().catch(error => {
  console.error(error)
  process.exitCode = 1
})
