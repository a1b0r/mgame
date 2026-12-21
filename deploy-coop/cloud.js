'use strict'
const createRoom = require('./server')
const { server, key } = createRoom()
const port = Number(process.env.PORT || 10000)
server.listen(port, '0.0.0.0', () => {
  const origin = process.env.RENDER_EXTERNAL_URL
  console.log(origin ? `Invite: ${origin}/#coop=${key}` : `Listening on port ${port}`)
})
