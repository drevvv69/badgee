// Storage layer: MongoDB (via mongoose) when MONGO_URI is set,
// otherwise a zero-config in-memory store (data resets on restart).
const crypto = require('crypto')

function memoryStore() {
  const users = []
  const exercises = []
  const newId = () => crypto.randomBytes(12).toString('hex')
  return {
    name: 'in-memory',
    async createUser(username) {
      const user = { username, _id: newId() }
      users.push(user)
      return user
    },
    async listUsers() {
      return users.map((u) => ({ ...u }))
    },
    async findUser(id) {
      const u = users.find((x) => x._id === id)
      return u ? { ...u } : null
    },
    async addExercise(userId, { description, duration, date }) {
      const ex = { userId, description, duration, date }
      exercises.push(ex)
      return { ...ex }
    },
    async listExercises(userId, { from, to, limit }) {
      let out = exercises.filter((e) => e.userId === userId)
      if (from) out = out.filter((e) => e.date >= from)
      if (to) out = out.filter((e) => e.date <= to)
      out.sort((a, b) => a.date - b.date)
      if (limit) out = out.slice(0, limit)
      return out.map((e) => ({ ...e }))
    },
  }
}

function mongoStore(uri) {
  const mongoose = require('mongoose')
  mongoose.connect(uri).catch((err) => {
    console.error('MongoDB connection error:', err.message)
    process.exit(1)
  })
  const User = mongoose.model(
    'User',
    new mongoose.Schema({ username: { type: String, required: true } })
  )
  const Exercise = mongoose.model(
    'Exercise',
    new mongoose.Schema({
      userId: { type: String, required: true, index: true },
      description: { type: String, required: true },
      duration: { type: Number, required: true },
      date: { type: Date, required: true },
    })
  )
  const plainUser = (u) => ({ username: u.username, _id: u._id.toString() })
  return {
    name: 'mongodb',
    async createUser(username) {
      return plainUser(await User.create({ username }))
    },
    async listUsers() {
      return (await User.find().lean()).map(plainUser)
    },
    async findUser(id) {
      if (!mongoose.isValidObjectId(id)) return null
      const u = await User.findById(id).lean()
      return u ? plainUser(u) : null
    },
    async addExercise(userId, data) {
      const e = await Exercise.create({ userId, ...data })
      return { userId, description: e.description, duration: e.duration, date: e.date }
    },
    async listExercises(userId, { from, to, limit }) {
      const q = { userId }
      if (from || to) {
        q.date = {}
        if (from) q.date.$gte = from
        if (to) q.date.$lte = to
      }
      let cursor = Exercise.find(q).sort({ date: 1 })
      if (limit) cursor = cursor.limit(limit)
      return (await cursor.lean()).map((e) => ({
        description: e.description,
        duration: e.duration,
        date: e.date,
      }))
    },
  }
}

module.exports = () =>
  process.env.MONGO_URI ? mongoStore(process.env.MONGO_URI) : memoryStore()
