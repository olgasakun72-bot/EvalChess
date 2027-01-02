-- Execute this SQL in Supabase SQL Editor (https://app.supabase.com/project/fhztaynewakwutpemmrl/sql)

-- 1. Profiles table
CREATE TABLE IF NOT EXISTS profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT UNIQUE NOT NULL,
  username TEXT UNIQUE NOT NULL,
  rating INTEGER DEFAULT 1500,
  games_played INTEGER DEFAULT 0,
  games_won INTEGER DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 2. Games table
CREATE TABLE IF NOT EXISTS games (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  opponent_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  mode TEXT NOT NULL CHECK (mode IN ('1v1', '2v2')),
  result TEXT NOT NULL CHECK (result IN ('win', 'loss', 'draw')),
  pgn TEXT,
  moves_count INTEGER DEFAULT 0,
  accuracy INTEGER DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 3. Online presence table (for real-time online counter)
CREATE TABLE IF NOT EXISTS online_presence (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  last_seen TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 4. Indexes
CREATE INDEX IF NOT EXISTS idx_games_player_id ON games(player_id);
CREATE INDEX IF NOT EXISTS idx_games_created_at ON games(created_at);
CREATE INDEX IF NOT EXISTS idx_online_presence_last_seen ON online_presence(last_seen);

-- 5. Enable Row Level Security (RLS)
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE games ENABLE ROW LEVEL SECURITY;
ALTER TABLE online_presence ENABLE ROW LEVEL SECURITY;

-- 6. RLS Policies

-- Profiles: users can read all profiles, update only their own
CREATE POLICY "Profiles are viewable by everyone" ON profiles
  FOR SELECT USING (true);

CREATE POLICY "Users can update their own profile" ON profiles
  FOR UPDATE USING (auth.uid() = id);

-- Games: users can read all games, insert their own
CREATE POLICY "Games are viewable by everyone" ON games
  FOR SELECT USING (true);

CREATE POLICY "Users can insert their own games" ON games
  FOR INSERT WITH CHECK (auth.uid() = player_id);

-- Online presence: users can manage their own presence
CREATE POLICY "Users can manage their own presence" ON online_presence
  FOR ALL USING (auth.uid() = user_id);

-- 7. Function to auto-create profile on signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, email, username)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'username', split_part(NEW.email, '@', 1))
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 8. Trigger to auto-create profile
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 9. Function to update rating after game
CREATE OR REPLACE FUNCTION update_rating_after_game()
RETURNS TRIGGER AS $$
DECLARE
  rating_change INTEGER;
  opponent_rating INTEGER;
  expected_score FLOAT;
  k_factor INTEGER := 32;
BEGIN
  -- Get opponent's rating (if exists)
  IF NEW.opponent_id IS NOT NULL THEN
    SELECT rating INTO opponent_rating FROM profiles WHERE id = NEW.opponent_id;
  ELSE
    opponent_rating := 1500; -- Default for bots
  END IF;

  -- Calculate rating change based on result
  IF NEW.result = 'win' THEN
    rating_change := k_factor;
  ELSIF NEW.result = 'loss' THEN
    rating_change := -k_factor;
  ELSE
    rating_change := 0; -- Draw
  END IF;

  -- Update player's rating and stats
  UPDATE profiles
  SET 
    rating = GREATEST(0, rating + rating_change),
    games_played = games_played + 1,
    games_won = games_won + CASE WHEN NEW.result = 'win' THEN 1 ELSE 0 END
  WHERE id = NEW.player_id;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 10. Trigger to update rating after game insert
CREATE TRIGGER after_game_insert
  AFTER INSERT ON games
  FOR EACH ROW EXECUTE FUNCTION update_rating_after_game();
