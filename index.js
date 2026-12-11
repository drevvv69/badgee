const express = require('express')
const app = express()
const cors = require('cors')
require('dotenv').config()
const createStore = require('./lib/store')

const store = createStore()

app.use(cors())
app.use(express.urlencoded({ extended: false }))
app.use(express.json())
app.use(express.static('public'))
app.get('/', (req, res) => {
  res.sendFile(__dirname + '/views/index.html')
})

// Wrap async handlers so errors reach the error middleware
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next)

// Parse yyyy-mm-dd as a UTC date so toDateString() is timezone-stable.
// Returns undefined for empty input, null for invalid input.
function parseDate(value) {
  if (value === undefined || value === null || value === '') return undefined
  const s = String(value).trim()
  const d = /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(s + 'T00:00:00Z') : new Date(s)
  return isNaN(d.getTime()) ? null : d
}

const utcStr = (d) => {
  const local = new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())
  return local.toDateString()
}

// Create a new user
app.post('/api/users', wrap(async (req, res) => {
  const username = (req.body.username || '').trim()
  if (!username) return res.status(400).json({ error: 'username is required' })
  res.json(await store.createUser(username))
}))

// List all users
app.get('/api/users', wrap(async (req, res) => {
  res.json(await store.listUsers())
}))

// Add an exercise
app.post('/api/users/:_id/exercises', wrap(async (req, res) => {
  const user = await store.findUser(req.params._id)
  if (!user) return res.status(404).json({ error: 'user not found' })

  const description = (req.body.description || '').trim()
  const duration = Number(req.body.duration)
  if (!description) return res.status(400).json({ error: 'description is required' })
  if (req.body.duration === undefined || req.body.duration === '' || !Number.isFinite(duration))
    return res.status(400).json({ error: 'duration must be a number' })

  let date = parseDate(req.body.date)
  if (date === null) return res.status(400).json({ error: 'invalid date' })
  if (date === undefined) {
    const now = new Date()
    date = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()))
  }

  const ex = await store.addExercise(user._id, { description, duration, date })
  res.json({
    username: user.username,
    description: ex.description,
    duration: ex.duration,
    date: utcStr(ex.date),
    _id: user._id,
  })
}))

// Get an exercise log: ?from=yyyy-mm-dd&to=yyyy-mm-dd&limit=n
app.get('/api/users/:_id/logs', wrap(async (req, res) => {
  const user = await store.findUser(req.params._id)
  if (!user) return res.status(404).json({ error: 'user not found' })

  const from = parseDate(req.query.from)
  const to = parseDate(req.query.to)
  if (from === null || to === null) return res.status(400).json({ error: 'invalid date' })
  let limit
  if (req.query.limit !== undefined && req.query.limit !== '') {
    limit = parseInt(req.query.limit, 10)
    if (!Number.isInteger(limit) || limit < 0) return res.status(400).json({ error: 'invalid limit' })
  }

  const exercises = await store.listExercises(user._id, { from, to, limit: limit || undefined })
  const log = exercises.map((e) => ({
    description: e.description,
    duration: e.duration,
    date: utcStr(e.date),
  }))
  res.json({ username: user.username, count: log.length, _id: user._id, log })
}))

// Error handler
app.use((err, req, res, next) => {
  console.error(err)
  res.status(500).json({ error: 'internal server error' })
})

const listener = app.listen(process.env.PORT || 3000, () => {
  console.log(`Your app is listening on port ${listener.address().port} (storage: ${store.name})`)
})
