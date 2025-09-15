import requests
import json
import csv
import os
from datetime import datetime, timezone, timedelta
import time
from typing import Dict, List, Optional

class InstagramAnalytics:
    def __init__(self, access_token: str, user_id: str):
        self.access_token = access_token
        self.user_id = user_id
        self.base_url = "https://graph.instagram.com"
        
    def make_request(self, endpoint: str, params: Dict = None) -> Dict:
        """Make API request with error handling"""
        if params is None:
            params = {}
        params['access_token'] = self.access_token
        
        try:
            response = requests.get(f"{self.base_url}/{endpoint}", params=params)
            response.raise_for_status()
            return response.json()
        except requests.exceptions.RequestException as e:
            print(f"❌ Error making request: {e}")
            return {}
    
    def get_profile_info(self) -> Dict:
        """Get profile information"""
        print("🔍 Mengambil informasi profil...")
        
        params = {
            "fields": "id,username,account_type,media_count,followers_count,follows_count,name,biography,website,profile_picture_url"
        }
        
        return self.make_request(self.user_id, params)
    
    def get_media_list(self, limit: int = 100) -> List[Dict]:
        """Get list of media posts with basic engagement data"""
        print(f"📱 Mengambil daftar media (limit: {limit})...")
        
        params = {
            "fields": "id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,username,like_count,comments_count",
            "limit": limit
        }
        
        response = self.make_request(f"{self.user_id}/media", params)
        return response.get('data', [])
    
    def get_media_insights(self, media_id: str, media_type: str) -> Dict:
        """Get insights for specific media with correct metrics per type"""
        
        if media_type == "VIDEO":  
            # Reels/Video
            metric_sets = [
                ["views", "reach", "likes", "comments", "shares", "saved", "total_interactions", 
                "ig_reels_video_view_total_time", "ig_reels_avg_watch_time"],
                ["views", "reach", "likes", "comments", "shares"],  # fallback
                ["views"],  # minimal
            ]
        elif media_type == "CAROUSEL_ALBUM":
            metric_sets = [
                ["reach", "likes", "comments", "shares", "saved", "total_interactions"],
                ["reach"],
            ]
        else:  # IMAGE
            metric_sets = [
                ["reach", "likes", "comments", "shares", "saved", "total_interactions"],
                ["reach"],
            ]
        
        for metrics in metric_sets:
            try:
                params = {"metric": ",".join(metrics)}
                response = requests.get(
                    f"{self.base_url}/{media_id}/insights",
                    params={**params, 'access_token': self.access_token}
                )

                print(f"Trying metrics {metrics} for media {media_id}, status code: {response.status_code}")

                if response.status_code == 200:
                    return response.json()
                elif response.status_code == 400:
                    print(f"Error response: {response.text}")
                    continue
                else:
                    response.raise_for_status()

            except requests.exceptions.RequestException:
                continue

        print(f"⚠️  Tidak bisa mengambil insights untuk media {media_id}")
        return {}



    
    def get_account_insights(self, period: str = "day", since: str = None, until: str = None) -> Dict:
        """Get account-level insights with fallback options"""
        print(f"📊 Mengambil insights akun (periode: {period})...")
        
        # Try different metric combinations, starting with most basic
        metric_sets = [
            ["impressions", "reach", "profile_views"],
            ["impressions", "reach"],
            ["profile_views"],
            ["impressions"]
        ]
        
        base_params = {"period": period}
        if since:
            base_params['since'] = since
        if until:
            base_params['until'] = until
        
        # Try each metric set until one works
        for metrics in metric_sets:
            try:
                params = {**base_params, "metric": ",".join(metrics)}
                response = requests.get(
                    f"{self.base_url}/{self.user_id}/insights",
                    params={**params, 'access_token': self.access_token}
                )
                
                if response.status_code == 200:
                    return response.json()
                elif response.status_code == 400:
                    # Try next metric set
                    continue
                else:
                    response.raise_for_status()
                    
            except requests.exceptions.RequestException:
                continue
        
        # If all fail, try to get basic profile info instead
        print("⚠️  Insights akun tidak tersedia, menampilkan info profil...")
        return self.get_profile_info()
    
    def analyze_reels_basic(self) -> List[Dict]:
        """Analyze reels using basic data (no insights required)"""
        print("🎬 Menganalisis reels dengan data dasar...")
        
        media_list = self.get_media_list(limit=200)
        reels_data = []
        
        for media in media_list:
            if media.get('media_type') == 'VIDEO':
                print(f"📹 Processing reel: {media.get('id')}")
                
                # Get basic data that doesn't require insights
                reel_analysis = {
                    'id': media.get('id'),
                    'caption': media.get('caption', ''),
                    'timestamp': media.get('timestamp'),
                    'permalink': media.get('permalink'),
                    'media_url': media.get('media_url'),
                    'thumbnail_url': media.get('thumbnail_url'),
                    'like_count': media.get('like_count', 0),
                    'comments_count': media.get('comments_count', 0)
                }
                
                # Add calculated fields
                post_time = None
                if media.get('timestamp'):
                    try:
                        post_time = datetime.fromisoformat(media['timestamp'].replace('Z', '+00:00'))
                        reel_analysis['post_date'] = post_time.strftime('%Y-%m-%d')
                        reel_analysis['post_time'] = post_time.strftime('%H:%M')
                        reel_analysis['day_of_week'] = post_time.strftime('%A')
                        reel_analysis['post_hour'] = post_time.hour
                    except:
                        pass
                
                # Calculate basic engagement rate (likes + comments)
                total_engagement = reel_analysis['like_count'] + reel_analysis['comments_count']
                reel_analysis['total_engagement'] = total_engagement
                
                # Caption analysis
                caption = reel_analysis['caption']
                reel_analysis['caption_length'] = len(caption) if caption else 0
                reel_analysis['hashtag_count'] = len([word for word in caption.split() if word.startswith('#')]) if caption else 0
                reel_analysis['mention_count'] = len([word for word in caption.split() if word.startswith('@')]) if caption else 0
                
                reels_data.append(reel_analysis)
                time.sleep(0.5)  # Reduced rate limiting since no insights calls
        
        return reels_data
    
    def analyze_reels(self) -> List[Dict]:
        """Analyze all reels with comprehensive insights"""
        print("🎬 Menganalisis semua reels...")
        
        media_list = self.get_media_list(limit=200)
        reels_data = []
        
        for media in media_list:
            # print(media)
            
            if media.get('media_type') == 'VIDEO':
                print(f"📹 Analyzing reel: {media.get('id')}")
                
                # Get insights (with fallback handling)
                insights = self.get_media_insights(media['id'], media['media_type'])

                wib = datetime.fromisoformat(media.get('timestamp').replace('Z', '+00:00')).astimezone(
                    timezone(timedelta(hours=7))
                )
                
                # Combine media data with insights
                reel_analysis = {
                    'id': media.get('id'),
                    'caption': media.get('caption', ''),
                    'timestamp': wib,
                    # 'permalink': media.get('permalink'),
                    # 'media_url': media.get('media_url'),
                    # 'thumbnail_url': media.get('thumbnail_url'),
                    'like_count': media.get('like_count', 0),  # Basic engagement from media endpoint
                    'comments_count': media.get('comments_count', 0)
                }
                
                # Add insights data if available
                if insights and 'data' in insights:
                    for insight in insights['data']:
                        metric_name = insight.get('name')
                        metric_value = insight.get('values', [{}])[0].get('value', 0)
                        reel_analysis[metric_name] = metric_value
                else:
                    # Add default values if insights not available
                    reel_analysis.update({
                        'impressions': 'N/A',
                        'reach': 'N/A', 
                        'video_views': 'N/A'
                    })
                
                reels_data.append(reel_analysis)
                time.sleep(1)  # Rate limiting
        
        return reels_data
    
    def get_hashtag_performance(self, hashtag: str, limit: int = 50) -> Dict:
        """Get hashtag performance (if available)"""
        print(f"🏷️ Analyzing hashtag: #{hashtag}")
        
        # Note: This requires Instagram Business Account and specific permissions
        params = {
            "fields": "id,name",
            "q": hashtag,
            "limit": limit
        }
        
        return self.make_request("ig_hashtag_search", params)
    
    def export_to_csv(self, data: List[Dict], filename: str):
        """Export data to CSV"""
        if not data:
            print("❌ Tidak ada data untuk diekspor")
            return
        
        os.makedirs('exports', exist_ok=True)
        filepath = f"exports/{filename}_{datetime.now().strftime('%Y%m%d_%H%M%S')}.csv"
        
        with open(filepath, 'w', newline='', encoding='utf-8') as file:
            writer = csv.DictWriter(file, fieldnames=data[0].keys())
            writer.writeheader()
            writer.writerows(data)
        
        print(f"✅ Data berhasil diekspor ke: {filepath}")
    
    def export_to_json(self, data: Dict, filename: str):
        """Export data to JSON"""
        os.makedirs('exports', exist_ok=True)
        filepath = f"exports/{filename}_{datetime.now().strftime('%Y%m%d_%H%M%S')}.json"
        
        with open(filepath, 'w', encoding='utf-8') as file:
            json.dump(data, file, indent=2, ensure_ascii=False, default=str)
        
        print(f"✅ Data berhasil diekspor ke: {filepath}")
    
    def analyze_best_posting_times(self, reels_data: List[Dict]) -> Dict:
        """Analyze best posting times based on engagement"""
        if not reels_data:
            return {}
        
        time_performance = {}
        
        for i, reel in enumerate(reels_data):
            timestamp = reel.get('timestamp')
            if not timestamp:
                continue
                
            try:
                # Handle different timestamp formats
                if isinstance(timestamp, str):
                    post_time = datetime.fromisoformat(timestamp)
                elif isinstance(timestamp, datetime):
                    # Timestamp sudah dalam bentuk datetime object
                    post_time = timestamp
                else:
                    print(f"⚠️  Unexpected timestamp format for reel {i}: {type(timestamp)} - {timestamp}")
                    continue
                    
                hour = post_time.hour
                day_of_week = post_time.strftime('%A')
                
                # Calculate engagement from available metrics
                # Gunakan field yang ada di JSON Anda
                likes = reel.get('likes', reel.get('like_count', 0))
                comments = reel.get('comments', reel.get('comments_count', 0))
                shares = reel.get('shares', 0)
                saved = reel.get('saved', 0)
                
                # Pastikan semua nilai adalah integer
                likes = likes if isinstance(likes, int) else 0
                comments = comments if isinstance(comments, int) else 0
                shares = shares if isinstance(shares, int) else 0
                saved = saved if isinstance(saved, int) else 0
                
                # Bisa juga pakai total_interactions langsung jika tersedia
                engagement = reel.get('total_interactions', likes + comments + shares + saved)
                
                if hour not in time_performance:
                    time_performance[hour] = {
                        'total_engagement': 0, 
                        'count': 0, 
                        'days': {},
                        'total_views': 0,
                        'total_reach': 0
                    }
                
                time_performance[hour]['total_engagement'] += engagement
                time_performance[hour]['count'] += 1
                time_performance[hour]['total_views'] += reel.get('views', 0)
                time_performance[hour]['total_reach'] += reel.get('reach', 0)
                
                if day_of_week not in time_performance[hour]['days']:
                    time_performance[hour]['days'][day_of_week] = 0
                time_performance[hour]['days'][day_of_week] += engagement
            
            except Exception as e:
                print(f"⚠️  Error processing reel {i}: {e}")
                print(f"    Timestamp: {timestamp} (type: {type(timestamp)})")
                continue
        
        # Calculate averages
        for hour in time_performance:
            if time_performance[hour]['count'] > 0:
                count = time_performance[hour]['count']
                time_performance[hour]['avg_engagement'] = time_performance[hour]['total_engagement'] / count
                time_performance[hour]['avg_views'] = time_performance[hour]['total_views'] / count
                time_performance[hour]['avg_reach'] = time_performance[hour]['total_reach'] / count
        
        return time_performance

def display_menu():
    """Display main menu"""
    print("\n" + "="*50)
    print("📱 INSTAGRAM ANALYTICS TOOL")
    print("="*50)
    print("1. 👤 Lihat Profil")
    print("2. 🎬 Analisis Reels (Basic)")
    print("3. 🎯 Analisis Reels (Coba dengan Insights)")
    print("4. 📊 Download Insights Akun")
    print("5. 📈 Analisis Waktu Posting Terbaik")
    print("6. 📱 Lihat Media Terbaru")
    print("7. 🏷️ Analisis Hashtag")
    print("8. 📄 Ekspor Data ke CSV")
    print("9. 💾 Ekspor Data ke JSON")
    print("10. 🔧 Ganti Token/User ID")
    print("0. 🚪 Keluar")
    print("="*50)

def main():
    """Main application"""
    print("🚀 Selamat datang di Instagram Analytics Tool!")
    
    # Get credentials
    access_token = input("Masukkan Access Token: ").strip()
    user_id = input("Masukkan Instagram User ID: ").strip()
    
    if not access_token or not user_id:
        print("❌ Access token dan User ID harus diisi!")
        return
    
    analytics = InstagramAnalytics(access_token, user_id)
    
    # Storage for analysis data
    profile_data = {}
    reels_data = []
    account_insights = {}
    
    while True:
        display_menu()
        choice = input("\nPilih menu (0-9): ").strip()
        
        if choice == "1":
            print("\n📋 INFORMASI PROFIL")
            print("-" * 30)
            profile_data = analytics.get_profile_info()
            
            if profile_data:
                print(f"👤 Username: @{profile_data.get('username', 'N/A')}")
                print(f"📝 Nama: {profile_data.get('name', 'N/A')}")
                print(f"🏢 Tipe Akun: {profile_data.get('account_type', 'N/A')}")
                print(f"📱 Total Media: {profile_data.get('media_count', 'N/A')}")
                print(f"👥 Followers: {profile_data.get('followers_count', 'N/A')}")
                print(f"➡️ Following: {profile_data.get('follows_count', 'N/A')}")
                print(f"📖 Bio: {profile_data.get('biography', 'N/A')[:100]}...")
                print(f"🌐 Website: {profile_data.get('website', 'N/A')}")
            
        elif choice == "2":
            print("\n🎬 ANALISIS REELS (BASIC)")
            print("-" * 30)
            reels_data = analytics.analyze_reels_basic()
            
            if reels_data:
                print(f"✅ Berhasil menganalisis {len(reels_data)} reels")
                
                print("\n🏆 TOP 5 REELS BERDASARKAN TOTAL ENGAGEMENT:")
                sorted_reels = sorted(
                    reels_data, 
                    key=lambda x: x.get('total_engagement', 0), 
                    reverse=True
                )
                
                for i, reel in enumerate(sorted_reels[:5]):
                    likes = reel.get('like_count', 0)
                    comments = reel.get('comments_count', 0)
                    total_eng = reel.get('total_engagement', 0)
                    hashtags = reel.get('hashtag_count', 0)
                    
                    print(f"{i+1}. 👍 {likes:,} likes | 💬 {comments:,} comments | 🔥 {total_eng:,} total")
                    print(f"   📅 {reel.get('post_date', 'N/A')} | 🕐 {reel.get('post_time', 'N/A')} | 🏷️ {hashtags} hashtags")
                    print(f"   📝 {reel.get('caption', '')[:60]}...")
                    print()
                
                # Show posting pattern analysis
                print("\n📊 POLA POSTING:")
                day_counts = {}
                hour_counts = {}
                
                for reel in reels_data:
                    day = reel.get('day_of_week')
                    hour = reel.get('post_hour')
                    
                    if day:
                        day_counts[day] = day_counts.get(day, 0) + 1
                    if hour is not None:
                        hour_counts[hour] = hour_counts.get(hour, 0) + 1
                
                print("📅 Posting per hari:")
                for day, count in sorted(day_counts.items(), key=lambda x: x[1], reverse=True):
                    print(f"   {day}: {count} posts")
                
                print("\n🕐 Jam posting tersering:")
                for hour, count in sorted(hour_counts.items(), key=lambda x: x[1], reverse=True)[:5]:
                    print(f"   {hour:02d}:00 - {count} posts")
            
        elif choice == "3":
            print("\n🎯 ANALISIS REELS (DENGAN INSIGHTS)")
            print("-" * 30)
            print("⚠️  Mencoba mengambil insights (mungkin gagal jika permission terbatas)")
            reels_data = analytics.analyze_reels()
            
            if reels_data:
                print(f"✅ Berhasil menganalisis {len(reels_data)} reels")
                
                print("\n🏆 TOP 5 REELS BERDASARKAN LIKES:")
                sorted_reels = sorted(
                    reels_data, 
                    key=lambda x: x.get('like_count', 0) if isinstance(x.get('like_count'), int) else 0, 
                    reverse=True
                )
                
                for i, reel in enumerate(sorted_reels[:5]):
                    likes = reel.get('like_count', 0)
                    comments = reel.get('comments_count', 0)
                    views = reel.get('video_views', 'N/A')
                    impressions = reel.get('impressions', 'N/A')
                    
                    print(f"{i+1}. Likes: {likes:,} | Comments: {comments:,}")
                    if views != 'N/A':
                        print(f"   Views: {views:,}")
                    if impressions != 'N/A':
                        print(f"   Impressions: {impressions:,}")
                    print(f"   Caption: {reel.get('caption', '')[:50]}...")
                    print()
            
        elif choice == "4":
            print("\n📊 INSIGHTS AKUN")
            print("-" * 30)
            period = input("Pilih periode (day/week/days_28): ").strip() or "day"
            account_insights = analytics.get_account_insights(period)
            
            if account_insights:
                if 'data' in account_insights:
                    # Display insights data
                    print(f"\n📈 INSIGHTS UNTUK PERIODE: {period.upper()}")
                    for insight in account_insights['data']:
                        metric_name = insight.get('name')
                        values = insight.get('values', [])
                        if values:
                            value = values[0].get('value', 0)
                            print(f"📊 {metric_name}: {value:,}")
                else:
                    # Display profile data as fallback
                    print("\n👤 INFORMASI PROFIL (Insights tidak tersedia)")
                    print(f"👤 Username: @{account_insights.get('username', 'N/A')}")
                    print(f"📱 Total Media: {account_insights.get('media_count', 'N/A')}")
                    if 'followers_count' in account_insights:
                        print(f"👥 Followers: {account_insights.get('followers_count', 'N/A'):,}")
                    if 'follows_count' in account_insights:
                        print(f"➡️ Following: {account_insights.get('follows_count', 'N/A'):,}")
            else:
                print("❌ Tidak bisa mengambil data insights atau profil")
                
        elif choice == "5":
            if not reels_data:
                print("❌ Silakan jalankan analisis reels terlebih dahulu (menu 2 atau 3)")
                continue
                
            print("\n📈 ANALISIS WAKTU POSTING TERBAIK")
            print("-" * 50)
            time_analysis = analytics.analyze_best_posting_times(reels_data)
            
            if time_analysis:
                sorted_hours = sorted(
                    time_analysis.items(), 
                    key=lambda x: x[1].get('avg_engagement', 0), 
                    reverse=True
                )
                
                print("🕐 JAM TERBAIK UNTUK POSTING:")
                print(f"{'Jam':<6} {'Avg Eng':<10} {'Avg Views':<12} {'Avg Reach':<12} {'Posts':<8}")
                print("-" * 50)
                
                for hour, data in sorted_hours[:10]:  # Show top 10
                    avg_eng = data.get('avg_engagement', 0)
                    avg_views = data.get('avg_views', 0)
                    avg_reach = data.get('avg_reach', 0)
                    count = data.get('count', 0)
                    print(f"{hour:02d}:00  {avg_eng:<10.1f} {avg_views:<12.1f} {avg_reach:<12.1f} {count:<8}")
            else:
                print("❌ Tidak ada data waktu posting yang valid")
        
        elif choice == "6":
            print("\n📱 MEDIA TERBARU")
            print("-" * 30)
            media_list = analytics.get_media_list(limit=10)
            
            for i, media in enumerate(media_list):
                print(f"{i+1}. Tipe: {media.get('media_type')}")
                print(f"   Tanggal: {media.get('timestamp', '')[:10]}")
                print(f"   👍 {media.get('like_count', 0)} likes | 💬 {media.get('comments_count', 0)} comments")
                print(f"   Caption: {media.get('caption', '')[:50]}...")
                print(f"   Link: {media.get('permalink')}")
                print()
        
        elif choice == "7":
            print("\n🏷️ ANALISIS HASHTAG")
            print("-" * 30)
            hashtag = input("Masukkan hashtag (tanpa #): ").strip()
            if hashtag:
                hashtag_data = analytics.get_hashtag_performance(hashtag)
                print(f"Data hashtag untuk #{hashtag}:")
                print(json.dumps(hashtag_data, indent=2))
        
        elif choice == "8":
            print("\n📄 EKSPOR KE CSV")
            print("-" * 30)
            print("1. Ekspor data reels")
            print("2. Ekspor data profil")
            
            export_choice = input("Pilih data yang akan diekspor: ").strip()
            
            if export_choice == "1" and reels_data:
                analytics.export_to_csv(reels_data, "reels_analysis")
            elif export_choice == "2" and profile_data:
                analytics.export_to_csv([profile_data], "profile_data")
            else:
                print("❌ Data tidak tersedia atau pilihan tidak valid")
        
        elif choice == "9":
            print("\n💾 EKSPOR KE JSON")
            print("-" * 30)
            all_data = {
                'profile': profile_data,
                'reels': reels_data,
                'account_insights': account_insights,
                'export_timestamp': datetime.now().isoformat()
            }
            analytics.export_to_json(all_data, "complete_analysis")
        
        elif choice == "10":
            print("\n🔧 GANTI KREDENSIAL")
            print("-" * 30)
            access_token = input("Masukkan Access Token baru: ").strip()
            user_id = input("Masukkan User ID baru: ").strip()
            
            if access_token and user_id:
                analytics = InstagramAnalytics(access_token, user_id)
                print("✅ Kredensial berhasil diperbarui")
        
        elif choice == "0":
            print("\n👋 Terima kasih telah menggunakan Instagram Analytics Tool!")
            break
        
        else:
            print("❌ Pilihan tidak valid. Silakan pilih menu 0-9.")
        
        input("\nTekan Enter untuk melanjutkan...")

if __name__ == "__main__":
    main()